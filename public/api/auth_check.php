<?php
require_once __DIR__ . '/config.php';
require_once __DIR__ . '/db.php';
require_once __DIR__ . '/migrate.php';

// Role hierarchy: super_admin > counselor > editor
$ROLE_HIERARCHY = ['editor' => 1, 'counselor' => 2, 'super_admin' => 3];

function require_auth(string $minRole = 'editor') {
    global $ROLE_HIERARCHY;

    if (!isset($_SESSION['user_id'])) {
        http_response_code(401);
        echo json_encode(["error" => "Unauthorized access. Please log in."]);
        exit();
    }

    try {
        $db = Database::getConnection();
        ensure_multiuser_schema($db);
        ensure_auth_schema($db);

        // Absolute 12-hour session expiry: anchored at login, not refreshed
        if (
            !isset($_SESSION['login_time']) ||
            time() - (int) $_SESSION['login_time'] > 12 * 60 * 60
        ) {
            session_unset();
            session_destroy();
            http_response_code(401);
            echo json_encode(["error" => "Session expired. Please log in again."]);
            exit();
        }

        // Role lookup + revocation + account-status check: a bumped
        // session_version (password change / admin reset) or a disabled
        // account invalidates every existing session instantly.
        $stmt = $db->prepare("SELECT role, session_version, is_active FROM users WHERE id = ?");
        $stmt->execute([$_SESSION['user_id']]);
        $row = $stmt->fetch();

        if (
            !$row ||
            !(int) $row['is_active'] ||
            (int) $row['session_version'] !== (int) ($_SESSION['session_version'] ?? -1)
        ) {
            session_unset();
            session_destroy();
            http_response_code(401);
            echo json_encode(["error" => "Session expired. Please log in again."]);
            exit();
        }

        $_SESSION['role'] = $row['role'];

        if (($ROLE_HIERARCHY[$row['role']] ?? 0) < ($ROLE_HIERARCHY[$minRole] ?? 99)) {
            http_response_code(403);
            echo json_encode(["error" => "Forbidden — your account does not have permission for this action."]);
            exit();
        }
    } catch (Exception $e) {
        // Auth checks fail CLOSED — availability never outranks access control
        http_response_code(500);
        echo json_encode(["error" => "Authentication check failed. Please try again."]);
        exit();
    }
}

// Spec-facing alias: require_role('super_admin') enforces the same
// hierarchical gate as require_auth('super_admin').
function require_role(string $role) {
    require_auth($role);
}
