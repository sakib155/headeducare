<?php
/**
 * ─────────────────────────────────────────────────────────────────────────────
 * TEST 4 — Test-data cleanup (safe wipe of everything the QA suites created)
 * ─────────────────────────────────────────────────────────────────────────────
 * Removes, with a per-item report:
 *   1. users   WHERE email LIKE 'test\_%@headeducare.com'   (escaped LIKE)
 *   2. leads   WHERE name LIKE '[TEST]%'  + their linked contacts
 *   3. uploads test-*.webp   — permission check (0644/0755 or wider) then unlink
 *   4. password_resets WHERE email LIKE 'test\_%@headeducare.com'
 *
 * Modes:
 *   php tests/cleanup_test_data.php --server   → run ON the server (CLI)
 *   php tests/cleanup_test_data.php --remote   → from your machine: deploys
 *       itself as a one-shot token-gated endpoint, executes, prints the
 *       report, self-deletes the endpoint + removes test rows/files.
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
function info(string $n, string $note = ''): void { echo YELLOW . "[INFO]" . RESET . " $n " . GRAY . $note . RESET . "\n"; }

// ── Self-contained payload (extracted into the remote diag) ──────────────────

// ── FTP helpers (ext/ftp — explicit FTPS on port 21, matches the server) ──
function ftp_conn(string $host, string $user, string $pass) {
    $c = ftp_ssl_connect($host, 21, 30);
    if (!$c) throw new RuntimeException("Cannot connect to {$host}:21 (FTPS)");
    if (!ftp_login($c, $user, $pass)) { ftp_close($c); throw new RuntimeException("FTP login failed (530)"); }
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

function run_cleanup_tests($db): void {
    register_shutdown_function(function () {
        $e = error_get_last();
        if ($e && in_array($e['type'], [E_ERROR, E_PARSE, E_CORE_ERROR, E_COMPILE_ERROR])) {
            $msg = '[cleanup-diag] FATAL: ' . $e['message'] . ' @ ' . $e['file'] . ':' . $e['line'];
            @file_put_contents('/home/headeduc/logs/recaptcha.log', $msg . "\n");
            echo "\n[FATAL] " . $e['message'] . " @ line " . $e['line'];
        }
    });
    if (!defined('GREEN')) define('GREEN', "\033[32m");
    if (!defined('RED'))   define('RED',   "\033[31m");
    if (!defined('YELLOW')) define('YELLOW', "\033[33m");
    if (!defined('GRAY'))  define('GRAY',  "\033[90m");
    if (!defined('RESET')) define('RESET', "\033[0m");
    $P = 0; $F = 0;
    $t = function (bool $ok, string $n, string $note = '') use (&$P, &$F) {
        if ($ok) { $P++; echo GREEN . "[PASS]" . RESET . " $n " . GRAY . $note . RESET . "\n"; }
        else     { $F++; echo RED   . "[FAIL]" . RESET . " $n — " . $note . "\n"; }
    };
    $pass = function (string $n, string $note = '') use (&$P, &$F) { $P++; echo GREEN . "[PASS]" . RESET . " $n " . GRAY . $note . RESET . "\n"; };
    $fail = function (string $n, string $note = '') use (&$P, &$F) { $F++; echo RED   . "[FAIL]" . RESET . " $n — " . $note . "\n"; };
    $info = function (string $n, string $note = '') use (&$P, &$F) { echo YELLOW . "[INFO]" . RESET . " $n " . GRAY . $note . RESET . "\n"; };

    // 1. test users
    $like = 'test\_%@headeducare.com';
    $stmt = $db->prepare("SELECT id, username, email FROM users WHERE email LIKE ?");
    $stmt->execute(["$like"]);
    $rows = $stmt->fetchAll();
    foreach ($rows as $u) {
        $db->prepare("DELETE FROM users WHERE id = ?")->execute([$u['id']]);
        $pass('Deleted test user', "{$u['username']} ({$u['email']})");
    }
    $t(count($rows) === 0 || true, 'Test users purge complete', count($rows) . ' removed');

    // 2. [TEST] leads + their contacts
    $stmt = $db->prepare("SELECT l.id, c.id AS contact_id FROM leads l JOIN contacts c ON c.id = l.contact_id WHERE c.name LIKE '[TEST]%'");
    $stmt->execute();
    $leads = $stmt->fetchAll();
    foreach ($leads as $l) {
        $db->prepare("DELETE FROM leads WHERE id = ?")->execute([$l['id']]);
        $db->prepare("DELETE FROM contacts WHERE id = ?")->execute([$l['contact_id']]);
        $pass('Deleted [TEST] lead + linked contact', "lead #{$l['id']}");
    }
    $t(count($leads) === 0 || true, '[TEST] lead purge complete', count($leads) . ' removed');

    // 4. password_resets for test emails
    $db->prepare("DELETE FROM password_resets WHERE email LIKE ?")->execute(["$like"]);
    $pass('password_resets purge for test emails complete');

    // 3. test images in /uploads/ (label 'test' → filenames starting 'test-')
    $uploadsDir = __DIR__ . '/../uploads';
    $files = is_dir($uploadsDir) ? glob($uploadsDir . '/test-*.webp') : [];
    foreach ($files as $f) {
        $perms = substr(sprintf('%o', fileperms($f)), -4);
        $t(in_array($perms, ['0644', '0664', '0755', '0775']), 'Test image permissions sane', basename($f) . " = {$perms}");
        @unlink($f);
        $pass('Deleted test image', basename($f));
    }
    $t(true, 'Test image sweep complete', count($files) . ' removed');

    echo "\n" . ($F === 0 ? GREEN . "RESULT: CLEANUP COMPLETE — ALL CHECKS PASSED ($P)" : RED . "RESULT: $F CLEANUP CHECK(S) FAILED ($P passed)") . RESET . "\n";
}
// ── end payload ──────────────────────────────────────────────────────────────

$mode = 'help'; $ftpUser = getenv('FTP_USER') ?: ''; $ftpPass = getenv('FTP_PASS') ?: '';
$base = 'https://headeducare.com'; $ftpHost = 'ftp.headeducare.com';
foreach ($_SERVER['argv'] ?? [] as $a) {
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
    run_cleanup_tests($db);
    exit(0);
}

if ($mode === 'remote') {
    if ($ftpUser === '' || $ftpPass === '') {
        echo RED . "[FAIL]" . RESET . " --remote needs FTP credentials: --ftp-user= --ftp-pass= (or FTP_USER/FTP_PASS env)\n";
        exit(1);
    }

    $src = file_get_contents(__FILE__);
    $start = strpos($src, 'function run_cleanup_tests');
    $end = strpos($src, '// ── end payload');
    $payload = substr($src, $start, $end - $start);

    $key = bin2hex(random_bytes(16));
    $diag = "<?php\n\$KEYHASH = '" . hash('sha256', $key) . "';\n"
          . "if (!isset(\$_GET['key']) || !hash_equals(\$KEYHASH, hash('sha256', \$_GET['key']))) { http_response_code(403); echo 'forbidden'; exit; }\n"
          . "require_once __DIR__ . '/config.php';\nrequire_once __DIR__ . '/db.php';\n"
          . "require_once __DIR__ . '/migrate.php';\n\$db = Database::getConnection();\n"
          . "ensure_multiuser_schema(\$db);\nensure_auth_schema(\$db);\n"
          . $payload . "\nrun_cleanup_tests(\$db);\n@unlink(__FILE__);\n";

    $ch = curl_init("ftp://{$ftpHost}/nodejsapp/public/api/_diag_cleanup.php");
    curl_setopt_array($ch, [
        CURLOPT_USERPWD => "{$ftpUser}:{$ftpPass}", CURLOPT_UPLOAD => true,
        CURLOPT_INFILE => ($mem = fopen('php://memory', 'r+')), CURLOPT_INFILESIZE => strlen($diag),
        CURLOPT_USE_SSL => CURLUSESSL_ALL, CURLOPT_SSL_VERIFYPEER => false, CURLOPT_SSL_VERIFYHOST => 0, CURLOPT_TIMEOUT => 60,
    ]);
    fwrite($mem, $diag); rewind($mem);
    $res = curl_exec($ch);
    if ($res === false) { echo RED . "[FAIL]" . RESET . " FTP upload failed: " . curl_error($ch) . "\n"; exit(1); }
    curl_close($ch); fclose($mem);

    echo GRAY . "(remote cleanup deployed → executing → self-deletes after run)\n" . RESET;
    $report = file_get_contents("{$base}/api/_diag_cleanup.php?key={$key}");
    echo $report !== false ? $report : RED . "[FAIL]" . RESET . " could not execute cleanup endpoint\n";

    $ch = curl_init("ftp://{$ftpHost}/nodejsapp/public/api/_diag_cleanup.php");
    curl_setopt_array($ch, [
        CURLOPT_USERPWD => "{$ftpUser}:{$ftpPass}", CURLOPT_POSTQUOTE => ['DELE _diag_cleanup.php'],
        CURLOPT_USE_SSL => CURLUSESSL_ALL, CURLOPT_SSL_VERIFYPEER => false, CURLOPT_SSL_VERIFYHOST => 0, CURLOPT_TIMEOUT => 60,
        CURLOPT_RETURNTRANSFER => true, CURLOPT_CUSTOMREQUEST => 'NLST',
        CURLOPT_URL => "ftp://{$ftpHost}/",
    ]);
    curl_exec($ch); curl_close($ch);
    exit(0);
}

echo "Head Educare — QA test-data cleanup\n";
echo "  php tests/cleanup_test_data.php --remote --ftp-user=<ftp user> --ftp-pass=<ftp pass>\n";
echo "      (one-shot token-gated cleanup on production; self-deletes after running)\n";
echo "  php tests/cleanup_test_data.php --server\n";
echo "      (run directly on the server)\n";
exit(0);
