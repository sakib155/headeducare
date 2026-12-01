<?php
/**
 * ─────────────────────────────────────────────────────────────────────────────
 * TEST — User Management API pipeline (end-to-end lifecycle)
 * ─────────────────────────────────────────────────────────────────────────────
 * Verifies, against the live API:
 *   1. Create User       POST /api/users.php?action=create (counselor) → 200
 *                        + welcome email dispatched (welcome_email_sent flag)
 *                        + the user is actually stored (visible in the list)
 *   2. Email Dispatch    welcome_email_sent === true in the create response
 *                        (the SMTP transport ran without throwing)
 *   3. Authenticate      POST /api/auth.php with the new user's credentials
 *                        → session returned with role='counselor'
 *   4. RBAC              counselor GET /api/users.php → 403
 *                        counselor DELETE /api/leads.php?id=… → 403
 *   5. Self Password     POST /api/profile.php action=change_password
 *                        → old password stops working, new one works
 *   6. Delete User       DELETE /api/users.php?id=<new_id> (super_admin)
 *                        → 200 and the user can no longer log in
 *   + Safety guards      primary Super Admin delete → 403
 *                        self-delete / self-reset → 400/403
 *
 * Usage:
 *   php tests/test_user_management.php --base=https://headeducare.com \
 *       --email=ashirabdal@gmail.com --password=YOUR_CURRENT_PASSWORD
 * Credentials default to env ADMIN_EMAIL / ADMIN_PASSWORD. If the admin login
 * fails, everything authenticated is reported as SKIPPED (exit code 0).
 * Exit code: 0 = all passed/skipped, 1 = at least one FAIL.
 * ─────────────────────────────────────────────────────────────────────────────
 */

error_reporting(E_ALL & ~E_DEPRECATED);
ini_set('display_errors', '1');

const GREEN  = "\033[32m";
const RED    = "\033[31m";
const YELLOW = "\033[33m";
const CYAN   = "\033[36m";
const GRAY   = "\033[90m";
const BOLD   = "\033[1m";
const RESET  = "\033[0m";

$BASE  = 'https://headeducare.com';
$EMAIL = getenv('ADMIN_EMAIL') ?: '';
$PASS  = getenv('ADMIN_PASSWORD') ?: '';
foreach ($_SERVER['argv'] ?? [] as $a) {
    if (str_starts_with($a, '--base='))     $BASE  = rtrim(substr($a, 7), '/');
    if (str_starts_with($a, '--email='))    $EMAIL = substr($a, 8);
    if (str_starts_with($a, '--password=')) $PASS  = substr($a, 11);
}

$JAR_DIR = sys_get_temp_dir() . '/headeducare-um-' . getmypid();
@mkdir($JAR_DIR, 0700, true);
$ADMIN_JAR     = "$JAR_DIR/admin.jar";
$COUNSELOR_JAR = "$JAR_DIR/counselor.jar";

$PASS_N = 0; $FAIL_N = 0; $SKIP_N = 0;

function section(string $t): void {
    echo "\n" . BOLD . CYAN . "── {$t} " . str_repeat('─', max(1, 60 - strlen($t))) . RESET . "\n";
}
function pass(string $n, string $note = ''): void {
    global $PASS_N; $PASS_N++;
    echo GREEN . "[PASS]" . RESET . " $n " . GRAY . $note . RESET . "\n";
}
function fail(string $n, string $note = ''): void {
    global $FAIL_N; $FAIL_N++;
    echo RED . "[FAIL]" . RESET . " $n — " . $note . "\n";
}
function skip(string $n, string $note = ''): void {
    global $SKIP_N; $SKIP_N++;
    echo YELLOW . "[SKIP]" . RESET . " $n " . GRAY . $note . RESET . "\n";
}
function summary(): void {
    global $PASS_N, $FAIL_N, $SKIP_N;
    echo "\n" . BOLD . "════════ SUMMARY ══════════════════════════════════════\n" . RESET;
    printf("  %s%d passed%s   %s%d failed%s   %s%d skipped%s\n",
        GREEN, $PASS_N, RESET, $FAIL_N ? RED : GRAY, $FAIL_N, RESET, YELLOW, $SKIP_N, RESET);
    echo BOLD . "═══════════════════════════════════════════════════════\n" . RESET;
}

function http(string $method, string $url, ?string $jar = null, ?array $json = null): array {
    $ch = curl_init($url);
    $opts = [CURLOPT_CUSTOMREQUEST => $method, CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 60];
    if ($jar) { $opts[CURLOPT_COOKIEJAR] = $jar; $opts[CURLOPT_COOKIEFILE] = $jar; }
    if ($json !== null) {
        $opts[CURLOPT_HTTPHEADER] = ['Content-Type: application/json'];
        $opts[CURLOPT_POSTFIELDS] = json_encode($json);
    }
    curl_setopt_array($ch, $opts);
    $body = curl_exec($ch);
    $code = curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
    curl_close($ch);
    return ['code' => $code, 'json' => json_decode((string) $body, true), 'body' => (string) $body];
}

echo BOLD . CYAN . "\n── USER MANAGEMENT PIPELINE TESTS — {$BASE}\n" . RESET;

// ── 0. Unauthenticated gates ─────────────────────────────────────────────────
section('0. UNAUTHENTICATED ACCESS REJECTION');
$r = http('GET', "{$BASE}/api/users.php");
($r['code'] === 401) ? pass('Unauthenticated user list rejected', 'HTTP 401') : fail('Unauthenticated user list rejected', "HTTP {$r['code']}");
$r = http('POST', "{$BASE}/api/users.php?action=create", null, ['full_name' => 'X', 'email' => 'x@x.com', 'password' => '123456', 'role' => 'counselor']);
($r['code'] === 401) ? pass('Unauthenticated create rejected', 'HTTP 401') : fail('Unauthenticated create rejected', "HTTP {$r['code']}");
$r = http('DELETE', "{$BASE}/api/users.php?id=1");
($r['code'] === 401) ? pass('Unauthenticated delete rejected', 'HTTP 401') : fail('Unauthenticated delete rejected', "HTTP {$r['code']}");

// ── 1. Super admin login ─────────────────────────────────────────────────────
section('1. SUPER ADMIN LOGIN');
$r = http('POST', "{$BASE}/api/auth.php", $ADMIN_JAR, ['email' => $EMAIL, 'password' => $PASS]);
$loggedIn = false;
if ($EMAIL === '' || $PASS === '') {
    skip('Super admin login', 'no --email/--password given — authenticated suites will be skipped');
} elseif ($r['code'] === 200 && ($r['json']['user']['role'] ?? '') === 'super_admin') {
    pass('Super admin login', 'role=' . $r['json']['user']['role']);
    $loggedIn = true;
} else {
    fail('Super admin login', "HTTP {$r['code']} — " . substr($r['body'], 0, 110));
    summary(); exit(1);
}

// ── 2. CREATE USER ───────────────────────────────────────────────────────────
section('2. CREATE USER (WELCOME EMAIL DISPATCH)');
if (!$loggedIn) {
    for ($i = 0; $i < 3; $i++) skip('Create tests', 'skipped — admin login required');
    summary(); exit(0);
}
$rand    = bin2hex(random_bytes(3));
$newEmail = "test_um{$rand}@headeducare.com";
$newPass  = 'UM-' . bin2hex(random_bytes(8));
$r = http('POST', "{$BASE}/api/users.php?action=create", $ADMIN_JAR, [
    'full_name' => '[TEST] UM Pipeline Counselor',
    'email'     => $newEmail,
    'password'  => $newPass,
    'role'      => 'counselor',
]);
$created = false; $newId = null;
if ($r['code'] === 200 && ($r['json']['success'] ?? false)) {
    $newId = $r['json']['user']['id'] ?? null;
    pass('Create counselor user', "HTTP 200, id={$newId}, email={$newEmail}");
    ($r['json']['welcome_email_sent'] === true)
        ? pass('Welcome email dispatched via SMTP (no transport error)', 'welcome_email_sent=true')
        : fail('Welcome email dispatched via SMTP (no transport error)', 'welcome_email_sent=' . var_export($r['json']['welcome_email_sent'] ?? null, true));
    $created = true;
} else {
    fail('Create counselor user', "HTTP {$r['code']} — " . substr($r['body'], 0, 110));
    skip('Welcome email dispatched via SMTP', 'create failed');
}

// Duplicate email rejection
if ($created) {
    $r = http('POST', "{$BASE}/api/users.php?action=create", $ADMIN_JAR, [
        'full_name' => 'Duplicate', 'email' => $newEmail, 'password' => $newPass, 'role' => 'counselor',
    ]);
    ($r['code'] === 409) ? pass('Duplicate email rejected (409 Conflict)', $r['json']['error'] ?? '')
                         : fail('Duplicate email rejected (409 Conflict)', "HTTP {$r['code']}");
}

// Stored in MySQL (verified through the admin list — DB-backed)
if ($created) {
    $r = http('GET', "{$BASE}/api/users.php", $ADMIN_JAR);
    $found = null;
    foreach (($r['json']['users'] ?? []) as $u) if ($u['email'] === $newEmail) $found = $u;
    ($found && ($found['role'] ?? '') === 'counselor')
        ? pass('User stored in MySQL (visible in admin list with role counselor)', "id={$found['id']}")
        : fail('User stored in MySQL (visible in admin list with role counselor)', 'user missing from list');
}

// ── 3. AUTHENTICATE THE NEW USER ─────────────────────────────────────────────
section('3. AUTHENTICATE NEW USER (ROLE = COUNSELOR)');
$cLogin = false;
if (!$created) {
    skip('Counselor login', 'create failed');
} else {
    $r = http('POST', "{$BASE}/api/auth.php", $COUNSELOR_JAR, ['email' => $newEmail, 'password' => $newPass]);
    if ($r['code'] === 200 && ($r['json']['user']['role'] ?? '') === 'counselor') {
        pass('Counselor login with created credentials', 'role=counselor');
        $cLogin = true;
    } else {
        fail('Counselor login with created credentials', "HTTP {$r['code']} — " . substr($r['body'], 0, 110));
    }
}

// ── 4. RBAC CHECKS ───────────────────────────────────────────────────────────
section('4. RBAC — COUNSELOR PERMISSION BOUNDARIES');
if (!$cLogin) {
    for ($i = 0; $i < 4; $i++) skip('RBAC boundary test', 'counselor login failed');
} else {
    $r = http('GET', "{$BASE}/api/users.php", $COUNSELOR_JAR);
    ($r['code'] === 403) ? pass('Counselor GET /users rejected (403)', '') : fail('Counselor GET /users rejected (403)', "HTTP {$r['code']}");
    $r = http('DELETE', "{$BASE}/api/leads.php?id=1", $COUNSELOR_JAR);
    ($r['code'] === 403) ? pass('Counselor DELETE /leads rejected (403)', '') : fail('Counselor DELETE /leads rejected (403)', "HTTP {$r['code']}");
    $r = http('POST', "{$BASE}/api/settings.php", $COUNSELOR_JAR, ['partner_universities' => 'QA']);
    ($r['code'] === 403) ? pass('Counselor POST /settings rejected (403)', '') : fail('Counselor POST /settings rejected (403)', "HTTP {$r['code']}");
}

// ── 5. SELF PASSWORD CHANGE ──────────────────────────────────────────────────
section('5. SELF PASSWORD CHANGE (PROFILE ENDPOINT)');
$newPass2 = 'UM-Rotated-' . bin2hex(random_bytes(4));
if (!$cLogin) {
    for ($i = 0; $i < 3; $i++) skip('Self password change tests', 'counselor login failed');
} else {
    $r = http('POST', "{$BASE}/api/profile.php", $COUNSELOR_JAR, [
        'action' => 'change_password',
        'current_password' => $newPass . '-WRONG',
        'new_password' => $newPass2,
        'confirm_password' => $newPass2,
    ]);
    ($r['code'] === 401) ? pass('Wrong current password rejected (401)', '') : fail('Wrong current password rejected (401)', "HTTP {$r['code']}");

    $r = http('POST', "{$BASE}/api/profile.php", $COUNSELOR_JAR, [
        'action' => 'change_password',
        'current_password' => $newPass,
        'new_password' => $newPass2,
        'confirm_password' => $newPass2,
    ]);
    ($r['code'] === 200 && ($r['json']['success'] ?? false))
        ? pass('Self password change (profile endpoint)', 'HTTP 200')
        : fail('Self password change (profile endpoint)', "HTTP {$r['code']}");

    // The OLD password must stop working
    $r = http('POST', "{$BASE}/api/auth.php", null, ['email' => $newEmail, 'password' => $newPass]);
    ($r['code'] === 401) ? pass('Old password no longer accepted (401)', '') : fail('Old password no longer accepted (401)', "HTTP {$r['code']}");

    // The NEW password works (fresh jar = clean session)
    $r = http('POST', "{$BASE}/api/auth.php", "$COUNSELOR_JAR.2", ['email' => $newEmail, 'password' => $newPass2]);
    ($r['code'] === 200 && ($r['json']['user']['role'] ?? '') === 'counselor')
        ? pass('New password accepted (role=counselor)', '')
        : fail('New password accepted (role=counselor)', "HTTP {$r['code']}");
}

// ── 6. SAFETY GUARDS + DELETE USER ───────────────────────────────────────────
section('6. DELETE USER + SAFETY GUARDS');
if (!$loggedIn) {
    for ($i = 0; $i < 5; $i++) skip('Delete/guard tests', 'admin login failed');
} else {
    $r = http('DELETE', "{$BASE}/api/users.php?id=1", $ADMIN_JAR);
    ($r['code'] === 403) ? pass('Primary Super Admin (id 1) delete blocked (403)', '') : fail('Primary Super Admin (id 1) delete blocked (403)', "HTTP {$r['code']}");

    $r = http('POST', "{$BASE}/api/users.php?action=toggle_active", $ADMIN_JAR, ['user_id' => 1]);
    ($r['code'] === 403) ? pass('Primary Super Admin deactivate blocked (403)', '') : fail('Primary Super Admin deactivate blocked (403)', "HTTP {$r['code']}");

    $r = http('POST', "{$BASE}/api/users.php?action=reset_password", $ADMIN_JAR, ['user_id' => (int) $_SESSION['user_id'] ?? 1, 'password' => 'SelfReset123']);
    ($r['code'] === 403) ? pass('Self password reset via admin endpoint blocked (403)', '') : fail('Self password reset via admin endpoint blocked (403)', "HTTP {$r['code']}");

    if ($created && $newId) {
        $r = http('DELETE', "{$BASE}/api/users.php?id={$newId}", $ADMIN_JAR);
        ($r['code'] === 200) ? pass('Delete test user (super_admin)', "id={$newId}") : fail('Delete test user (super_admin)', "HTTP {$r['code']}");
    }

    // The deleted user can no longer log in
    if ($created && $newId) {
        $r = http('POST', "{$BASE}/api/auth.php", "$COUNSELOR_JAR.3", ['email' => $newEmail, 'password' => $newPass2]);
        ($r['code'] === 401) ? pass('Deleted user cannot log in (401)', '') : fail('Deleted user cannot log in (401)', "HTTP {$r['code']}");
    }
}

@unlink($ADMIN_JAR); @unlink($COUNSELOR_JAR);
@unlink("$COUNSELOR_JAR.2"); @unlink("$COUNSELOR_JAR.3");
@rmdir($JAR_DIR);

summary();
exit($FAIL_N > 0 ? 1 : 0);
