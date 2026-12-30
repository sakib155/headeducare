<?php
// ─────────────────────────────────────────────────────────────────────────────
// Pop-Up Announcement Banner API
//   GET    /api/popup.php            public → currently active + date-valid
//                                    banner ({id, image_path, redirect_url})
//                                    or null; admin session → full list
//   POST   /api/popup.php            admin CRUD (multipart: fields + optional
//                                    "image" file; or JSON: {id, is_active}
//                                    quick toggle)
//   DELETE /api/popup.php?id=N       admin delete (super_admin)
// ─────────────────────────────────────────────────────────────────────────────

require_once __DIR__ . '/db.php';
require_once __DIR__ . '/auth_check.php';
require_once __DIR__ . '/audit.php';
require_once __DIR__ . '/log_helper.php';

header('Content-Type: application/json');

$method = $_SERVER['REQUEST_METHOD'];
$db = Database::getConnection();
ensure_popup_schema($db);

// ── Self-installing schema (same pattern as migrate.php) ───────────────────
function ensure_popup_schema($db) {
    static $done = false;
    if ($done) return;
    $done = true;
    try {
        $db->exec("CREATE TABLE IF NOT EXISTS popup_banners (
            id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
            title VARCHAR(150) NOT NULL,
            image_path VARCHAR(255) NOT NULL,
            redirect_url VARCHAR(500) NULL,
            is_active TINYINT(1) NOT NULL DEFAULT 1,
            start_at DATETIME NULL,
            end_at DATETIME NULL,
            created_at TIMESTAMP NOT NULL DEFAULT CURRENT_TIMESTAMP,
            updated_at TIMESTAMP NULL DEFAULT NULL ON UPDATE CURRENT_TIMESTAMP,
            KEY idx_active_schedule (is_active, start_at, end_at)
        ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci");
    } catch (Exception $e) {
        error_log('[popup] schema: ' . $e->getMessage());
        log_notify('[popup] schema failed: ' . $e->getMessage());
    }
}

// ── Helpers ─────────────────────────────────────────────────────────────────
function popup_is_scheduled_sql() {
    // NULL dates = always valid; otherwise the banner is live only inside its
    // window (end day inclusive)
    return "is_active = 1
        AND (start_at IS NULL OR start_at <= NOW())
        AND (end_at IS NULL OR end_at >= NOW())";
}

function popup_normalize_date($value, $isEnd) {
    // Accepts "YYYY-MM-DD" (from <input type=date>) or full "YYYY-MM-DD HH:MM:SS"
    $value = trim((string) $value);
    if ($value === '') return null;
    $dt = DateTime::createFromFormat('Y-m-d', $value);
    if ($dt && $dt->format('Y-m-d') === $value) {
        return $value . ($isEnd ? ' 23:59:59' : ' 00:00:00');
    }
    $dt = DateTime::createFromFormat('Y-m-d H:i:s', $value);
    if ($dt && $dt->format('Y-m-d H:i:s') === $value) {
        return $dt->format('Y-m-d H:i:s');
    }
    return false; // invalid
}

function popup_validate_url($value) {
    if ($value === '') return null;
    // Absolute http(s) link or an in-app path (/destination/germany)
    if (preg_match('#^https?://[^\s]+$#i', $value)) return $value;
    if (preg_match('#^/[^\s]*$#', $value)) return $value;
    return false;
}

// Validate + store the uploaded banner image. Rules: PNG/JPG/JPEG/WEBP,
// max 2 MB, re-encoded via GD (contain-fit within 1080×1080, no upscaling,
// no cropping — the banner is always displayed undistorted).
function popup_store_image(array $file, &$warning) {
    $MAX_BYTES = 2 * 1024 * 1024;
    $MAX_SIDE = 1080;

    if ($file['error'] !== UPLOAD_ERR_OK) {
        return "Upload failed (error code {$file['error']}). Please try again.";
    }
    if ($file['size'] > $MAX_BYTES) {
        return "File too large (" . round($file['size'] / 1048576, 1) . " MB). Maximum is 2 MB.";
    }

    $allowed = ['image/jpeg', 'image/png', 'image/webp'];
    $finfo = finfo_open(FILEINFO_MIME_TYPE);
    $mime = finfo_file($finfo, $file['tmp_name']);
    finfo_close($finfo);
    if (!in_array($mime, $allowed, true)) {
        return "Unsupported file type. Use PNG, JPG, JPEG, or WEBP.";
    }
    if (function_exists('mime_content_type')) {
        $mime2 = mime_content_type($file['tmp_name']);
        if ($mime2 && !in_array($mime2, $allowed, true)) {
            return "Unsupported file type. Use PNG, JPG, JPEG, or WEBP.";
        }
    }

    $dim = @getimagesize($file['tmp_name']);
    if (!$dim) {
        return "Could not read the image. The file may be corrupted.";
    }
    if ($dim[0] > 4096 || $dim[1] > 4096) {
        return "Image dimensions too large ({$dim[0]}×{$dim[1]}). Maximum is 4096×4096.";
    }
    if (abs(($dim[0] / $dim[1]) - 1) > 0.02) {
        $warning = "Banner is {$dim[0]}×{$dim[1]} — recommended is 1080×1080 (1:1 square). "
                 . "It will be shown with its own aspect ratio (no crop, no distortion).";
    }

    switch ($mime) {
        case 'image/jpeg': $src = @imagecreatefromjpeg($file['tmp_name']); break;
        case 'image/png':  $src = @imagecreatefrompng($file['tmp_name']);  break;
        case 'image/webp': $src = @imagecreatefromwebp($file['tmp_name']);  break;
        default:           $src = false;
    }
    if (!$src) {
        return "Could not process the image file.";
    }

    $srcW = imagesx($src);
    $srcH = imagesy($src);

    // Contain-fit within 1080×1080 (never upscale, never crop)
    $scale = min($MAX_SIDE / $srcW, $MAX_SIDE / $srcH, 1);
    $dstW = max(1, (int) round($srcW * $scale));
    $dstH = max(1, (int) round($srcH * $scale));

    $dst = imagecreatetruecolor($dstW, $dstH);
    if ($mime === 'image/png' || $mime === 'image/webp') {
        imagealphablending($dst, false);
        imagesavealpha($dst, true);
    } else {
        $white = imagecolorallocate($dst, 255, 255, 255);
        imagefill($dst, 0, 0, $white);
    }
    imagecopyresampled($dst, $src, 0, 0, 0, 0, $dstW, $dstH, $srcW, $srcH);

    $uploadsDir = __DIR__ . '/../uploads';
    if (!is_dir($uploadsDir)) {
        @mkdir($uploadsDir, 0755, true);
    }
    $name = 'popup-' . time() . '-' . bin2hex(random_bytes(4)) . '.webp';
    $outPath = $uploadsDir . '/' . $name;
    $ok = imagewebp($dst, $outPath, 85);

    imagedestroy($src);
    imagedestroy($dst);

    if (!$ok) {
        return "Failed to save the image on the server.";
    }
    $GLOBALS['popup_image_name'] = $name;
    return null; // success — caller reads popup_last_image_name()
}

function popup_last_image_name() {
    // Name is deterministic from the last store call — kept simple and
    // collision-proof by the random suffix inside popup_store_image()
    return $GLOBALS['popup_image_name'] ?? null;
}

// ── Routing ─────────────────────────────────────────────────────────────────
if ($method === 'GET') {
    $is_admin = isset($_SESSION['user_id']);

    if ($is_admin) {
        $rows = $db->query("SELECT id, title, image_path, redirect_url, is_active, start_at, end_at, created_at, updated_at
                            FROM popup_banners ORDER BY id DESC")->fetchAll();
        foreach ($rows as &$r) {
            $r['is_active'] = (bool) $r['is_active'];
        }
        echo json_encode($rows);
    } else {
        header('Cache-Control: no-store');
        $stmt = $db->query("SELECT id, image_path, redirect_url FROM popup_banners
                            WHERE " . popup_is_scheduled_sql() . " ORDER BY id DESC LIMIT 1");
        $row = $stmt->fetch();
        echo json_encode($row ?: null);
    }
    exit();
}

if ($method === 'POST') {
    require_auth('counselor');

    $contentType = $_SERVER['CONTENT_TYPE'] ?? '';

    // ── Quick status toggle via JSON {id, is_active} ──
    if (strpos($contentType, 'application/json') !== false) {
        $input = json_decode(file_get_contents('php://input'), true);
        $id = isset($input['id']) ? intval($input['id']) : 0;
        if (!$id || !isset($input['is_active'])) {
            http_response_code(400);
            echo json_encode(["error" => "id and is_active are required"]);
            exit();
        }
        $is_active = (int) (bool) $input['is_active'];
        $stmt = $db->prepare("UPDATE popup_banners SET is_active = ? WHERE id = ?");
        $stmt->execute([$is_active, $id]);
        audit($db, "popup.visibility", "popup_banners", $id, ["is_active" => (bool) $is_active]);
        echo json_encode(["message" => $is_active ? "Pop-up activated" : "Pop-up deactivated", "id" => $id, "is_active" => (bool) $is_active]);
        exit();
    }

    // ── Create / update (multipart form: fields + optional image) ──
    $id = isset($_POST['id']) ? intval($_POST['id']) : 0;
    $title = isset($_POST['title']) ? trim($_POST['title']) : '';
    $redirect_url = isset($_POST['redirect_url']) ? trim($_POST['redirect_url']) : '';
    $is_active = isset($_POST['is_active']) ? (int) (bool) $_POST['is_active'] : 1;
    $start_raw = isset($_POST['start_at']) ? $_POST['start_at'] : '';
    $end_raw = isset($_POST['end_at']) ? $_POST['end_at'] : '';

    if ($title === '' || mb_strlen($title) > 150) {
        http_response_code(400);
        echo json_encode(["error" => "Title is required (max 150 characters)"]);
        exit();
    }
    $redirect_url = popup_validate_url($redirect_url);
    if ($redirect_url === false) {
        http_response_code(400);
        echo json_encode(["error" => "Redirect URL must start with http://, https://, or / (in-app path)"]);
        exit();
    }
    $start_at = popup_normalize_date($start_raw, false);
    if ($start_at === false) {
        http_response_code(400);
        echo json_encode(["error" => "Start date must be a valid date (YYYY-MM-DD)"]);
        exit();
    }
    $end_at = popup_normalize_date($end_raw, true);
    if ($end_at === false) {
        http_response_code(400);
        echo json_encode(["error" => "End date must be a valid date (YYYY-MM-DD)"]);
        exit();
    }
    if ($start_at && $end_at && strtotime($end_at) < strtotime($start_at)) {
        http_response_code(400);
        echo json_encode(["error" => "End date must be on or after the start date"]);
        exit();
    }

    // Image: required on create, optional on update
    $warning = null;
    $newImage = null;
    $hasFile = isset($_FILES['image']) && $_FILES['image']['error'] !== UPLOAD_ERR_NO_FILE;
    if ($hasFile) {
        $err = popup_store_image($_FILES['image'], $warning);
        if ($err) {
            http_response_code(strpos($err, 'File too large') === 0 ? 413 : 400);
            echo json_encode(["error" => $err]);
            exit();
        }
        $newImage = '/uploads/' . popup_last_image_name();
    }

    if ($id > 0) {
        $stmt = $db->prepare("SELECT image_path FROM popup_banners WHERE id = ?");
        $stmt->execute([$id]);
        $existing = $stmt->fetch();
        if (!$existing) {
            http_response_code(404);
            echo json_encode(["error" => "Pop-up not found"]);
            exit();
        }
        if (!$newImage) {
            $newImage = $existing['image_path'];
        }
        $stmt = $db->prepare("UPDATE popup_banners
                              SET title = ?, image_path = ?, redirect_url = ?, is_active = ?, start_at = ?, end_at = ?
                              WHERE id = ?");
        $stmt->execute([$title, $newImage, $redirect_url, $is_active, $start_at, $end_at, $id]);

        // Replace image → drop the old file (keep the new one if same name)
        if ($hasFile && $existing['image_path'] && $existing['image_path'] !== $newImage) {
            $old = realpath(__DIR__ . '/..' . $existing['image_path']);
            if ($old && strpos($old, realpath(__DIR__ . '/../uploads')) === 0) {
                @unlink($old);
            }
        }
        audit($db, "popup.updated", "popup_banners", $id);
        echo json_encode(["message" => "Pop-up updated successfully", "id" => $id, "warning" => $warning]);
    } else {
        if (!$newImage) {
            http_response_code(400);
            echo json_encode(["error" => "Banner image is required"]);
            exit();
        }
        $stmt = $db->prepare("INSERT INTO popup_banners (title, image_path, redirect_url, is_active, start_at, end_at)
                              VALUES (?, ?, ?, ?, ?, ?)");
        $stmt->execute([$title, $newImage, $redirect_url, $is_active, $start_at, $end_at]);
        $newId = (int) $db->lastInsertId();
        audit($db, "popup.created", "popup_banners", $newId);
        echo json_encode(["message" => "Pop-up created successfully", "id" => $newId, "warning" => $warning]);
    }
    exit();
}

if ($method === 'DELETE') {
    require_auth('super_admin');

    $id = isset($_GET['id']) ? intval($_GET['id']) : 0;
    if (!$id) {
        http_response_code(400);
        echo json_encode(["error" => "Pop-up ID is required"]);
        exit();
    }

    $stmt = $db->prepare("SELECT image_path FROM popup_banners WHERE id = ?");
    $stmt->execute([$id]);
    $row = $stmt->fetch();
    if (!$row) {
        http_response_code(404);
        echo json_encode(["error" => "Pop-up not found"]);
        exit();
    }

    $stmt = $db->prepare("DELETE FROM popup_banners WHERE id = ?");
    $stmt->execute([$id]);

    if ($row['image_path']) {
        $file = realpath(__DIR__ . '/..' . $row['image_path']);
        if ($file && strpos($file, realpath(__DIR__ . '/../uploads')) === 0) {
            @unlink($file);
        }
    }

    audit($db, "popup.deleted", "popup_banners", $id);
    echo json_encode(["message" => "Pop-up deleted successfully"]);
    exit();
}

http_response_code(405);
echo json_encode(["error" => "Method not allowed"]);
