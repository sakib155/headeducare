<?php
require_once __DIR__ . '/db.php';
require_once __DIR__ . '/auth_check.php';
require_once __DIR__ . '/migrate.php';
require_once __DIR__ . '/audit.php';
require_once __DIR__ . '/sanitize.php';

header('Content-Type: application/json');

$method = $_SERVER['REQUEST_METHOD'];
$db = Database::getConnection();
ensure_multiuser_schema($db);

if ($method === 'POST') {
    // Check if updating lead status (requires admin auth)
    $action = isset($_GET['action']) ? $_GET['action'] : '';
    if ($action === 'update_status') {
        require_auth('counselor');
        $input = json_decode(file_get_contents('php://input'), true);
        $id = isset($input['id']) ? intval($input['id']) : 0;
        $status = isset($input['status']) ? trim($input['status']) : '';
        $version = isset($input['version']) && $input['version'] !== '' ? (int) $input['version'] : null;

        if (!$id || empty($status)) {
            http_response_code(400);
            echo json_encode(["error" => "Lead ID and status are required"]);
            exit();
        }

        // Load the current row state (old status for the audit trail + the
        // version baseline for optimistic locking)
        $stmt = $db->prepare("SELECT status, version FROM leads WHERE id = ?");
        $stmt->execute([$id]);
        $row = $stmt->fetch();

        if (!$row) {
            http_response_code(404);
            echo json_encode(["error" => "Lead not found"]);
            exit();
        }

        // Optimistic lock: if another admin saved this lead since it was
        // loaded, refuse instead of silently overwriting their change
        if ($version === null || (int) $row['version'] !== $version) {
            http_response_code(409);
            echo json_encode([
                "error" => "This lead was just updated by someone else.",
                "latest_status" => $row['status'],
                "latest_version" => (int) $row['version']
            ]);
            exit();
        }

        $stmt = $db->prepare("UPDATE leads SET status = ?, version = version + 1 WHERE id = ? AND version = ?");
        $stmt->execute([$status, $id, $version]);

        audit($db, 'lead.status_update', 'leads', $id, ['old' => $row['status'], 'new' => $status]);

        echo json_encode(["message" => "Lead status updated successfully"]);
        exit();
    }

    // Otherwise, create a new contact + lead (public access)
    require_once __DIR__ . '/rate_limit.php';
    if (!rate_limit_check($db, 'leads', 5, 600)) {
        http_response_code(429);
        echo json_encode(["error" => "Too many submissions. Please try again later."]);
        exit();
    }

    $input = json_decode(file_get_contents('php://input'), true);

    // reCAPTCHA v3 verification (bots submitting without a token fail here)
    require_once __DIR__ . '/recaptcha.php';
    $recaptcha = verify_recaptcha(
        isset($input['recaptcha_token']) ? (string) $input['recaptcha_token'] : '',
        'submit'
    );
    if (!$recaptcha['ok']) {
        http_response_code(400);
        echo json_encode(["error" => "Verification failed. Please try again."]);
        exit();
    }

    // Check required fields
    if (empty($input['name']) || empty($input['email']) || empty($input['phone'])) {
        http_response_code(400);
        echo json_encode(["error" => "Name, email, and phone are required fields."]);
        exit();
    }

    $name = sanitize_text($input['name'] ?? '', 120);
    $email = isset($input['email']) ? trim(strtolower($input['email'])) : '';
    $email = filter_var($email, FILTER_VALIDATE_EMAIL) ? $email : '';
    $phone = sanitize_text($input['phone'] ?? '', 40);
    $country_interest = sanitize_text($input['country_interest'] ?? '', 120) ?: null;
    $service_interest = sanitize_text($input['service_interest'] ?? '', 120) ?: null;
    $preferred_contact = sanitize_text($input['preferred_contact'] ?? '', 40) ?: null;
    $preferred_date = sanitize_text($input['preferred_date'] ?? '', 40) ?: null;
    $preferred_time = sanitize_text($input['preferred_time'] ?? '', 40) ?: null;
    $message = sanitize_text($input['message'] ?? '', 2000) ?: null;

    $db->beginTransaction();
    try {
        $stmt = $db->prepare("INSERT INTO contacts (name, email, phone, message, source) VALUES (?, ?, ?, ?, 'form')");
        $stmt->execute([$name, $email, $phone, $message]);
        $contactId = $db->lastInsertId();

        $stmt = $db->prepare("INSERT INTO leads
            (contact_id, country_interest, service_interest, preferred_contact, preferred_date, preferred_time, status)
            VALUES (?, ?, ?, ?, ?, ?, 'new')");
        $stmt->execute([
            $contactId, $country_interest, $service_interest,
            $preferred_contact, $preferred_date, $preferred_time
        ]);
        $leadId = $db->lastInsertId();
        $db->commit();

        // Email notification to staff (fires only on the public form path;
        // failures are logged by mailer.php and never block the 201 response)
        try {
            require_once __DIR__ . '/mailer.php';
            send_lead_notification([
                'lead_id' => $leadId,
                'name' => $name,
                'email' => $email,
                'phone' => $phone,
                'country_interest' => $country_interest,
                'service_interest' => $service_interest,
                'preferred_contact' => $preferred_contact,
                'preferred_date' => $preferred_date,
                'preferred_time' => $preferred_time,
                'message' => $message,
            ]);
        } catch (Throwable $e) {
            error_log('[leads] notification error: ' . $e->getMessage());
        }

        // Audit the form submission (fast INSERT — must not affect the visitor)
        audit($db, 'lead.create', 'leads', $leadId, ['name' => $name, 'source' => 'form']);

        http_response_code(201);
        echo json_encode(["message" => "Lead submitted successfully", "id" => $leadId]);
    } catch (Exception $e) {
        $db->rollBack();
        http_response_code(500);
        echo json_encode(["error" => "Failed to save lead"]);
    }

} elseif ($method === 'GET') {
    // Admin list of leads, joined with their contact
    require_auth();

    $stmt = $db->query("
        SELECT l.*, c.id AS contact_id, c.name, c.email, c.phone, c.message, c.source
        FROM leads l
        JOIN contacts c ON c.id = l.contact_id
        ORDER BY l.created_at DESC
    ");
    $leads = $stmt->fetchAll();

    echo json_encode($leads);

} elseif ($method === 'DELETE') {
    // Admin delete lead (the contact record remains) — admin role only
    require_auth('super_admin');

    $id = isset($_GET['id']) ? intval($_GET['id']) : 0;
    if (!$id) {
        http_response_code(400);
        echo json_encode(["error" => "Lead ID is required"]);
        exit();
    }

    $stmt = $db->prepare("DELETE FROM leads WHERE id = ?");
    $stmt->execute([$id]);

    audit($db, 'lead.delete', 'leads', $id);

    echo json_encode(["message" => "Lead deleted successfully"]);

} else {
    http_response_code(405);
    echo json_encode(["error" => "Method not allowed"]);
}
