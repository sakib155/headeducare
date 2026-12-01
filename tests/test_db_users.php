<?php
/**
 * ─────────────────────────────────────────────────────────────────────────────
 * TEST 1 — Database & User Management integrity tests
 * ─────────────────────────────────────────────────────────────────────────────
 * Modes:
 *   php tests/test_db_users.php --server          → run ON the server (CLI),
 *                                                   uses public/api/config.php
 *   php tests/test_db_users.php --remote          → run from your machine:
 *                                                   the script deploys itself as
 *                                                   a one-shot, token-gated
 *                                                   diagnostic endpoint, executes
 *                                                   the tests over HTTP, prints
 *                                                   the report, then deletes the
 *                                                   endpoint + test rows.
 *
 * Tests:
 *   1. DB connection + required tables exist
 *   2. Insert a counselor test user (bcrypt cost 12)
 *   3. Duplicate email rejection (UNIQUE constraint)
 *   4. password_verify() true/false
 *   5. Simulated login: last_login_at / last_login_ip update + read-back
 * Cleans up: deletes the test user afterwards.
 * ─────────────────────────────────────────────────────────────────────────────
 */

error_reporting(E_ALL & ~E_DEPRECATED);
ini_set('display_errors', '1');

const GREEN  = "\033[32m";
const RED    = "\033[31m";
const YELLOW = "\033[33m";
const GRAY   = "\033[90m";
const RESET  = "\033[0m";

function pass(string $n, string $note = ''): void { echo GREEN . "[PASS]" . RESET . " $n " . GRAY . $note . RESET . "\n"; }
function fail(string $n, string $note = ''): void { echo RED   . "[FAIL]" . RESET . " $n — " . $note . "\n"; }

// ── Self-contained test payload (extracted verbatim into the remote diag) ────

// ── FTP helpers (ext/ftp — explicit FTPS on port 21, matches the server) ──
function ftp_conn(string $host, string $user, string $pass) {
    $c = ftp_ssl_connect($host, 21, 30);
    if (!$c) throw new RuntimeException("Cannot connect to {$host}:21 (FTPS)");
    if (!@ftp_login($c, $user, $pass)) {
        $last = error_get_last()['message'] ?? 'unknown';
        ftp_close($c);
        throw new RuntimeException("FTP login failed: {$last}");
    }
    ftp_pasv($c, true);
    if (!ftp_chdir($c, '/nodejsapp/public/api')) throw new RuntimeException("FTP chdir failed");
    return $c;
}
function ftp_put_string($c, string $remote, string $content): bool {
    $mem = fopen('php://memory', 'r+');
    fwrite($mem, $content); rewind($mem);
    $ok = ftp_fput($c, $remote, $mem, FTP_BINARY);
    fclose($mem);
    return $ok;
}
function ftp_delete_file($c, string $remote): bool { return @ftp_delete($c, $remote); }

function run_db_tests($db): void {
    // self-contained: define the CLI colors (the remote diag runs standalone)
    if (!defined('GREEN'))  define('GREEN',  "[32m");
    if (!defined('RED'))    define('RED',    "[31m");
    if (!defined('RESET'))  define('RESET',  "[0m");
    if (!defined('GRAY'))   define('GRAY',   "[90m");
    $P = 0; $F = 0;
    $t = function (bool $ok, string $n, string $note = '') use (&$P, &$F) {
        if ($ok) { $P++; echo GREEN . "[PASS]" . RESET . " $n " . GRAY . $note . RESET . "\n"; }
        else     { $F++; echo RED   . "[FAIL]" . RESET . " $n — " . $note . "\n"; }
    };

    // 1. Connection + required tables
    $t(($db instanceof PDO), 'Database connection (PDO/MySQL)', get_class($db));
    $required = ['users', 'leads', 'password_resets', 'contacts', 'services', 'countries', 'testimonials', 'site_settings', 'audit_log'];
    foreach ($required as $tbl) {
        $exists = $db->query("SHOW TABLES LIKE " . $db->quote($tbl))->fetch();
        $t((bool) $exists, "Table `$tbl` exists");
    }

    // 2. Insert test user (counselor, bcrypt cost 12)
    $email = 'test_dbuser@headeducare.com';
    $hash  = password_hash('TestPass123', PASSWORD_BCRYPT, ['cost' => 12]);
    $db->prepare("DELETE FROM users WHERE email = ?")->execute([$email]); // idempotent reruns
    $stmt = $db->prepare("INSERT INTO users (username, full_name, email, password, role, is_active) VALUES (?, ?, ?, ?, 'counselor', 1)");
    $ok = $stmt->execute(['test_dbuser', 'DB Test User', $email, $hash]);
    $t($ok, "Insert counselor test user (bcrypt cost 12)", "email=$email");

    // 3. Duplicate email/username rejection (UNIQUE constraints)
    $rejected = false;
    try {
        $dup = $db->prepare("INSERT INTO users (username, email, password, role) VALUES (?, ?, ?, 'counselor')");
        $dup->execute(['test_dbuser', $email, $hash]);
    } catch (PDOException $e) {
        $rejected = ((int) $e->getCode() === 23000);
    }
    $t($rejected, 'Duplicate email rejected (UNIQUE constraint, SQLSTATE 23000)');

    // 4. password_verify()
    $stmt = $db->prepare("SELECT password FROM users WHERE email = ?");
    $stmt->execute([$email]);
    $row = $stmt->fetch();
    $t($row && password_verify('TestPass123', $row['password']), 'password_verify() accepts correct password');
    $t($row && !password_verify('WrongPass', $row['password']),  'password_verify() rejects wrong password');

    // 5. Simulated login: last_login_at / last_login_ip update + read-back
    $db->prepare("UPDATE users SET last_login_at = NOW(), last_login_ip = ? WHERE email = ?")
       ->execute(['203.0.113.77', $email]);
    $stmt = $db->prepare("SELECT last_login_at, last_login_ip FROM users WHERE email = ?");
    $stmt->execute([$email]);
    $login = $stmt->fetch();
    $t($login && !empty($login['last_login_at']) && $login['last_login_ip'] === '203.0.113.77',
       'Simulated login updates last_login_at / last_login_ip',
       'at=' . ($login['last_login_at'] ?? 'n/a'));

    // Cleanup
    $db->prepare("DELETE FROM users WHERE email = ?")->execute([$email]);
    $stmt = $db->prepare("SELECT id FROM users WHERE email = ?");
    $stmt->execute([$email]);
    $t(!$stmt->fetch(), 'Test user cleaned up');

    echo "\n" . ($F === 0 ? GREEN . "RESULT: ALL DB TESTS PASSED ($P)" : RED . "RESULT: $F DB TEST(S) FAILED ($P passed)") . RESET . "\n";
}
// ── end payload ──────────────────────────────────────────────────────────────

$args = $_SERVER['argv'] ?? [];
$mode = 'help'; $ftpUser = getenv('FTP_USER') ?: ''; $ftpPass = getenv('FTP_PASS') ?: '';
$base = 'https://headeducare.com'; $ftpHost = 'ftp.headeducare.com';
foreach ($args as $i => $a) {
    if ($a === '--server') $mode = 'server';
    if ($a === '--remote') $mode = 'remote';
    if (str_starts_with($a, '--base='))  $base    = substr($a, 7);
    if (str_starts_with($a, '--host='))  $ftpHost = substr($a, 7);
    if (str_starts_with($a, '--ftp-user=')) $ftpUser = substr($a, 11);
    if (str_starts_with($a, '--ftp-pass=')) $ftpPass = substr($a, 11);
}

if ($mode === 'server') {
    require_once __DIR__ . '/../public/api/config.php';
    require_once __DIR__ . '/../public/api/db.php';
    require_once __DIR__ . '/../public/api/migrate.php';
    $db = Database::getConnection();
    ensure_multiuser_schema($db);
    ensure_auth_schema($db);
    run_db_tests($db);
    exit(0);
}

if ($mode === 'remote') {
    if ($ftpUser === '' || $ftpPass === '') {
        echo RED . "[FAIL]" . RESET . " --remote needs FTP credentials: --ftp-user= --ftp-pass= (or FTP_USER/FTP_PASS env)\n";
        exit(1);
    }

    // Extract this file's own payload (function run_db_tests) for the diag
    $src    = file_get_contents(__FILE__);
    $start  = strpos($src, 'function run_db_tests');
    $end    = strpos($src, '// ── end payload');
    $payload = substr($src, $start, $end - $start);

    $key  = bin2hex(random_bytes(16));
    $diag = "<?php\n\$KEYHASH = '" . hash('sha256', $key) . "';\n"
          . "if (!isset(\$_GET['key']) || !hash_equals(\$KEYHASH, hash('sha256', \$_GET['key']))) { http_response_code(403); echo 'forbidden'; exit; }\n"
          . "require_once __DIR__ . '/config.php';\nrequire_once __DIR__ . '/db.php';\n"
          . "require_once __DIR__ . '/migrate.php';\n\$db = Database::getConnection();\n"
          . "ensure_multiuser_schema(\$db);\nensure_auth_schema(\$db);\n"
          . $payload . "\nrun_db_tests(\$db);\n@unlink(__FILE__);\n";

    // FTP upload (ext/ftp — explicit FTPS on port 21; verified working)
    $conn = null;
    try {
        $conn = ftp_conn($ftpHost, $ftpUser, $ftpPass);
        $diagName = '_diag_db_' . bin2hex(random_bytes(6)) . '.php';
        ftp_put_string($conn, $diagName, $diag);
    } catch (RuntimeException $e) {
        echo RED . "[FAIL]" . RESET . " FTP upload failed: " . $e->getMessage() . "\n";
        exit(1);
    }

    // Run + print the server-side colored report
    echo GRAY . "(remote diag deployed → executing → self-deletes after run)\n" . RESET;
    $report = file_get_contents("{$base}/api/_diag_db.php?key={$key}");
    echo $report !== false ? $report : RED . "[FAIL]" . RESET . " could not execute diagnostic endpoint\n";

    try {
        $conn = $conn ?: ftp_conn($ftpHost, $ftpUser, $ftpPass);
        ftp_delete_file($conn, $diagName);
    } catch (RuntimeException $e) {
        echo YELLOW . "[WARN]" . RESET . " diag cleanup failed: " . $e->getMessage() . " (delete manually if it lingers)\n";
    }
    exit(0);
}

echo "Head Educare — DB & User Management tests\n";
echo "  php tests/test_db_users.php --remote --ftp-user=<ftp user> --ftp-pass=<ftp pass>\n";
echo "      (runs against the production DB via a one-shot token-gated, self-deleting diagnostic)\n";
echo "  php tests/test_db_users.php --server\n";
echo "      (run directly on the server; uses public/api/config.php credentials)\n";
exit(0);
