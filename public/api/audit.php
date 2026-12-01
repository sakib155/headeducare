<?php
// ─────────────────────────────────────────────────────────────────────────────
// Audit trail. audit($db, action, entity, entityId, detail) writes one row
// per mutation into audit_log (and mirrors a line to the notify log file).
//
// Doubles as the admin-only listing endpoint when accessed directly as
// /api/audit.php (GET ?limit=N) — when included by other endpoints,
// SCRIPT_NAME differs and only the helper is defined.
// ─────────────────────────────────────────────────────────────────────────────

require_once __DIR__ . '/log_helper.php';

function audit($db, string $action, ?string $entity = null, ?int $entityId = null, ?array $detail = null) {
    $username = $_SESSION['username'] ?? 'public';
    $userId = $_SESSION['user_id'] ?? null;
    $ip = hash('sha256', $_SERVER['REMOTE_ADDR'] ?? '0.0.0.0');
    try {
        $stmt = $db->prepare(
            "INSERT INTO audit_log (user_id, username, action, entity, entity_id, detail, ip_hash)
             VALUES (?, ?, ?, ?, ?, ?, ?)"
        );
        $stmt->execute([
            $userId,
            $username,
            $action,
            $entity,
            $entityId,
            $detail ? json_encode($detail, JSON_UNESCAPED_UNICODE) : null,
            $ip,
        ]);
        log_notify("[audit] $action " . ($entity ? "$entity#$entityId" : '') . " user=$username" . ($detail ? ' ' . json_encode($detail, JSON_UNESCAPED_UNICODE) : ''));
    } catch (Exception $e) {
        log_notify('[audit] FAILED: ' . $e->getMessage());
    }
}

// ── Direct access = admin-only listing endpoint ──────────────────────────────
if (basename($_SERVER['SCRIPT_NAME'] ?? '') === 'audit.php') {
    require_once __DIR__ . '/auth_check.php';
    header('Content-Type: application/json');

    $db = Database::getConnection();
    ensure_multiuser_schema($db);
    require_auth('super_admin');

    $limit = max(1, min(500, isset($_GET['limit']) ? (int) $_GET['limit'] : 200));
    $stmt = $db->prepare("SELECT id, user_id, username, action, entity, entity_id, detail, created_at
                          FROM audit_log ORDER BY id DESC LIMIT " . $limit);
    $stmt->execute();
    echo json_encode($stmt->fetchAll());
    exit();
}
