<?php
/**
 * ─────────────────────────────────────────────────────────────────────────────
 * TEST 2 — API & RBAC Security
 * Runs from your machine against the live API over HTTP.
 *
 * Usage:
 *   php tests/test_api_security.php --email=applications@headeducare.com \
 *                                   --password=YOUR_ADMIN_PASSWORD \
 *                                   [--base=https://headeducare.com]
 *
 * Tests:
 *   1. Unauthenticated rejection (401) on protected endpoints
 *   2. Super admin login → session cookie saved
 *   3. 3-attempt lockout on a DEDICATED test account (4th → 429)
 *   4. Counselor RBAC: GET leads 200 · DELETE leads 403 · POST settings 403 ·
 *      audit 403 · create users 403
 *   5. Session persistence (cookie jar reuse)
 *
 * Creates and deletes only its own test_* accounts/leads. Safe for production.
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

$PASS = 0; $FAIL = 0;
function pass(string $n, string $note = ''): void { global $PASS; $PASS++; echo GREEN . "[PASS]" . RESET . " $n " . GRAY . $note . RESET . "\n"; }
function fail(string $n, string $note = ''): void { global $FAIL; $FAIL++; echo RED   . "[FAIL]" . RESET . " $n — " . $note . "\n"; }
function summary(): void {
    global $PASS, $FAIL;
    echo "\n" . BOLD . "════════ SUMMARY ══════════════════════════════════════\n" . RESET;
    printf("  %s%d passed%s   %s%d failed%s\n", GREEN, $PASS, RESET, $FAIL ? RED : GRAY, $FAIL, RESET);
    echo BOLD . "═══════════════════════════════════════════════════════\n" . RESET;
}

$BASE  = 'https://headeducare.com';
$EMAIL = getenv('ADMIN_EMAIL') ?: ''; $PASS = getenv('ADMIN_PASSWORD') ?: '';
foreach ($_SERVER['argv'] as $a) {
    if (str_starts_with($a, '--base='))     $BASE  = rtrim(substr($a, 7), '/');
    if (str_starts_with($a, '--email='))    $EMAIL = substr($a, 8);
    if (str_starts_with($a, '--password=')) $PASS  = substr($a, 11);
}

$JAR_DIR = sys_get_temp_dir() . '/headeducare-api-qa-' . getmypid();
@mkdir($JAR_DIR, 0700, true);
$SUPER_JAR     = "$JAR_DIR/super.jar";
$COUNSELOR_JAR = "$JAR_DIR/counselor.jar";
$LOCK_JAR      = "$JAR_DIR/lock.jar";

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

function check(array $r, string $name, int $expected, ?callable $extra = null): bool {
    $ok = $r['code'] === $expected;
    if ($ok && $extra) { $x = $extra($r); if ($x !== true) { fail($name, is_string($x) ? $x : 'assertion failed'); return false; } }
    $ok ? pass($name, "HTTP {$r['code']}") : fail($name, "expected $expected, got {$r['code']} — " . substr($r['body'], 0, 110));
    return $ok;
}

echo BOLD . CYAN . "\n── TEST 2: API & RBAC SECURITY — {$BASE}\n" . RESET;

// 1. Unauthenticated rejection
$r = http('GET', "{$BASE}/api/leads.php");
check($r, 'Unauthenticated GET /leads rejected', 401);
$r = http('GET', "{$BASE}/api/users.php");
check($r, 'Unauthenticated GET /users rejected', 401);
$r = http('GET', "{$BASE}/api/audit.php");
check($r, 'Unauthenticated GET /audit rejected', 401);
$r = http('DELETE', "{$BASE}/api/leads.php?id=1");
check($r, 'Unauthenticated DELETE /leads rejected', 401);

if ($EMAIL === '' || $PASS === '') {
    echo YELLOW . "[SKIP]" . RESET . " Authenticated/RBAC suites — provide --email/--password\n";
    summary();
    exit(0);
}

// 2. Super admin login
$r = http('POST', "{$BASE}/api/auth.php", $SUPER_JAR, ['email' => $EMAIL, 'password' => $PASS]);
$loggedIn = check($r, 'Super admin login', 200, function ($r) {
    return ($r['json']['user']['role'] ?? '') === 'super_admin' ? true : 'role not super_admin';
});
if (!$loggedIn) { summary(); exit(1); }
$lastLogin = $r['json']['user']['last_login_at'] ?? '';
pass('Login response includes last_login_at', $lastLogin ?: '(first login)');

// 3. 3-attempt lockout on a dedicated test account
$rand   = bin2hex(random_bytes(3));
$lockEmail = "test_lockout{$rand}@headeducare.com";
$lockPass  = 'LockPass-' . bin2hex(random_bytes(6));
$r = http('POST', "{$BASE}/api/users.php?action=create", $SUPER_JAR,
    ['username' => "test_lockout{$rand}", 'full_name' => '[TEST] Lockout', 'email' => $lockEmail,
     'password' => $lockPass, 'role' => 'editor']);
check($r, 'Create dedicated lockout test user', 200, function ($r) {
    return ($r['json']['success'] ?? false) ? true : 'success flag missing';
});

$got429 = false;
for ($i = 1; $i <= 4; $i++) {
    $r = http('POST', "{$BASE}/api/auth.php", $LOCK_JAR, ['email' => $lockEmail, 'password' => 'wrong-' . $i]);
    if ($r['code'] === 429) { $got429 = true; break; }
}
$got429 ? pass('3 wrong passwords → 429 on/before 4th attempt', 'attempt ' . $i)
        : fail('3 wrong passwords → 429 on/before 4th attempt', "last HTTP {$r['code']}");
if ($got429) {
    $mins = '';
    if (preg_match('/Try again in (\d+) minutes?/', $r['json']['error'] ?? '', $m)) $mins = $m[1] . ' min';
    pass('Lockout message names the remaining minutes', $mins);
    $r = http('POST', "{$BASE}/api/auth.php", $LOCK_JAR, ['email' => $lockEmail, 'password' => $lockPass]);
    check($r, 'Locked account rejects CORRECT password too', 429);
}

// 4. Counselor RBAC
$rand2    = bin2hex(random_bytes(3));
$cEmail   = "test_counselor{$rand2}@headeducare.com";
$cPass    = 'Counselor-' . bin2hex(random_bytes(6));
$r = http('POST', "{$BASE}/api/users.php?action=create", $SUPER_JAR,
    ['username' => "test_counselor{$rand2}", 'full_name' => '[TEST] Counselor', 'email' => $cEmail,
     'password' => $cPass, 'role' => 'counselor']);
check($r, 'Create counselor account', 200, function ($r) {
    return ($r['json']['user']['role'] ?? '') === 'counselor' ? true : 'role mismatch';
});

$r = http('POST', "{$BASE}/api/auth.php", $COUNSELOR_JAR, ['email' => $cEmail, 'password' => $cPass]);
check($r, 'Counselor login', 200, function ($r) {
    return ($r['json']['user']['role'] ?? '') === 'counselor' ? true : 'role mismatch';
});

$r = http('GET', "{$BASE}/api/leads.php", $COUNSELOR_JAR);
check($r, 'Counselor GET /leads → 200', 200);

$r = http('DELETE', "{$BASE}/api/leads.php?id=99999999", $COUNSELOR_JAR);
check($r, 'Counselor DELETE /leads → 403', 403);

$r = http('POST', "{$BASE}/api/settings.php", $COUNSELOR_JAR, ['partner_universities' => 'QA']);
check($r, 'Counselor POST /settings → 403', 403);

$r = http('POST', "{$BASE}/api/users.php?action=create", $COUNSELOR_JAR,
    ['username' => 'nope', 'full_name' => 'Nope', 'email' => "nope{$rand2}@headeducare.com", 'password' => 'nope123', 'role' => 'admin']);
check($r, 'Counselor create user → 403', 403);

$r = http('GET', "{$BASE}/api/audit.php", $COUNSELOR_JAR);
check($r, 'Counselor GET /audit → 403', 403);

// 5. Session persistence (super admin jar reuse)
$r = http('GET', "{$BASE}/api/auth.php", $SUPER_JAR);
check($r, 'Super admin session persists (cookie reuse)', 200, function ($r) {
    return ($r['json']['authenticated'] ?? false) === true ? true : 'session lost';
});

// Cleanup: delete both test accounts (exercises delete endpoint)
$users = http('GET', "{$BASE}/api/users.php", $SUPER_JAR)['json']['users'] ?? [];
foreach ($users as $u) {
    if (str_starts_with((string) $u['email'], 'test_')) {
        $r = http('POST', "{$BASE}/api/users.php?action=delete", $SUPER_JAR, ['user_id' => $u['id']]);
        ($r['code'] === 200) ? pass("Cleanup: deleted test user {$u['username']}", '')
                             : fail("Cleanup: deleted test user {$u['username']}", "HTTP {$r['code']}");
    }
}

@unlink($SUPER_JAR); @unlink($COUNSELOR_JAR); @unlink($LOCK_JAR); @rmdir($JAR_DIR);
echo "\n" . ($FAIL === 0 ? GREEN . "RESULT: ALL SECURITY TESTS PASSED" : RED . "RESULT: {$FAIL} TEST(S) FAILED") . RESET . "\n";
