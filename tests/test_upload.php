<?php
/**
 * ─────────────────────────────────────────────────────────────────────────────
 * TEST 3 — File Upload & Asset Pipeline
 * Runs from your machine against the live API.
 *
 * Usage:
 *   php tests/test_upload.php --email=applications@headeducare.com \
 *                             --password=YOUR_ADMIN_PASSWORD \
 *                             [--base=https://headeducare.com]
 *
 * Tests:
 *   1. Build a ~50KB JPEG in memory, upload via multipart/form-data
 *   2. Expect 200 + a valid public URL; verify the URL serves the image
 *   3. Upload test.php / payload.exe → strictly rejected (HTTP 415 — the API
 *      sniffs CONTENT via finfo, not the extension)
 *   4. File permissions (0644/0755) + deletion of the test file are handled
 *      by the server-side cleanup script (tests/cleanup_test_data.php),
 *      which can stat files inside /uploads/ over the web root.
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
function skip(string $n, string $note = ''): void { echo YELLOW . "[SKIP]" . RESET . " $n " . GRAY . $note . RESET . "\n"; }

function check(array $r, string $name, int $expected, ?callable $extra = null): bool {
    $ok = $r['code'] === $expected;
    if ($ok && $extra) { $x = $extra($r); if ($x !== true) { fail($name, is_string($x) ? $x : 'assertion failed'); return false; } }
    $ok ? pass($name, "HTTP {$r['code']}") : fail($name, "expected {$expected}, got {$r['code']} — " . substr($r['body'], 0, 110));
    return $ok;
}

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

$JAR = sys_get_temp_dir() . '/headeducare-upload-qa-' . getmypid() . '.jar';

function http(string $method, string $url, ?string $jar = null, ?array $json = null, ?array $fileField = null): array {
    $ch = curl_init($url);
    $opts = [CURLOPT_CUSTOMREQUEST => $method, CURLOPT_RETURNTRANSFER => true, CURLOPT_TIMEOUT => 120];
    if ($jar) { $opts[CURLOPT_COOKIEJAR] = $jar; $opts[CURLOPT_COOKIEFILE] = $jar; }
    if ($json !== null) {
        $opts[CURLOPT_HTTPHEADER] = ['Content-Type: application/json'];
        $opts[CURLOPT_POSTFIELDS] = json_encode($json);
    }
    if ($fileField !== null) $opts[CURLOPT_POSTFIELDS] = $fileField;
    curl_setopt_array($ch, $opts);
    $body = curl_exec($ch);
    $code = curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
    $type = curl_getinfo($ch, CURLINFO_CONTENT_TYPE);
    curl_close($ch);
    return ['code' => $code, 'json' => json_decode((string) $body, true), 'body' => (string) $body, 'type' => $type];
}

echo BOLD . CYAN . "\n── TEST 3: FILE UPLOAD & ASSET PIPELINE — {$BASE}\n" . RESET;

// 0. Unauthenticated upload must be rejected
$r = http('POST', "{$BASE}/api/upload.php", null, null,
    ['image' => new CURLStringFile(build_jpeg(512, 384), 'noauth.png', 'image/png')]);
check($r, 'Unauthenticated upload rejected', 401);

// Login
if ($EMAIL === '' || $PASS === '') {
    skip('Login + upload tests', 'no --email/--password given — only the unauth gate test runs');
    summary();
    exit(0);
}
$r = http('POST', "{$BASE}/api/auth.php", $JAR, ['email' => $EMAIL, 'password' => $PASS]);
$loggedIn = check($r, 'Login (valid credentials)', 200, function ($r) {
    return isset($r['json']['user']['id']) ? true : 'login failed';
});
if (!$loggedIn) { summary(); exit(1); }

// 1. ~50KB JPEG in memory
$jpeg = build_jpeg(800, 600, 50 * 1024);
pass('Built in-memory JPEG', sprintf('%d bytes (target ≥ %d)', strlen($jpeg), 50 * 1024));

// 2. Multipart upload (counselor/super_admin session)
$uploadedUrl = null;
$r = http('POST', "{$BASE}/api/upload.php?label=test&w=1024&h=576", $JAR, null,
    ['image' => new CURLStringFile($jpeg, 'qa-upload.jpg', 'image/jpeg')]);
$upOk = check($r, 'Multipart upload', 200, function ($r) {
    return ($r['json']['url'] ?? '') !== '' ? true : 'url missing';
});
if ($upOk) {
    $uploadedUrl = $r['json']['url'];
    pass('Valid public file URL returned', $uploadedUrl);

    // 3. Public serving check
    $pub = http('GET', $uploadedUrl);
    check($pub, 'Uploaded file publicly served', 200, function ($pub) {
        return str_starts_with($pub['body'], 'RIFF') || str_contains(strtolower($pub['type']), 'webp') ? true : 'not the uploaded webp';
    });
}

// 4. Disallowed types strictly rejected (content-sniffed via finfo → 415)
$phpFile = new CURLStringFile("<?php echo 'pwned'; unlink(__FILE__);", 'test.php', 'application/x-php');
$r = http('POST', "{$BASE}/api/upload.php", $JAR, null, ['image' => $phpFile]);
check($r, 'test.php upload rejected', 415, function ($r) {
    return in_array($r['code'], [400, 415]) ? true : 'expected 400/415';
});

$exeFile = new CURLStringFile("MZ\x90\x00" . str_repeat("\x00", 1024), 'payload.exe', 'application/octet-stream');
$r = http('POST', "{$BASE}/api/upload.php", $JAR, null, ['image' => $exeFile]);
check($r, 'payload.exe upload rejected', 415, function ($r) {
    return in_array($r['code'], [400, 415]) ? true : 'expected 400/415';
});

// 5. Permissions + deletion of the test file → server-side cleanup script
skip('Permissions (0755/0644) + test-file deletion', 'handled by cleanup_test_data.php (runs server-side)');

@unlink($JAR);
summary();
exit($FAIL > 0 ? 1 : 0);

// ── helpers ──────────────────────────────────────────────────────────────────

function build_jpeg(int $w, int $h, int $minBytes = 0): string {
    if (function_exists('imagecreatetruecolor')) {
        $im = imagecreatetruecolor($w, $h);
        // random noise → incompressible JPEG that reliably exceeds size targets
        for ($y = 0; $y < $h; $y++) {
            for ($x = 0; $x < $w; $x++) {
                imagesetpixel($im, $x, $y, imagecolorallocate($im, random_int(0, 255), random_int(0, 255), random_int(0, 255)));
            }
        }
        ob_start();
        imagejpeg($im, null, 92);
        $data = ob_get_clean();
        imagedestroy($im);
    } else {
        // GD-less fallback: minimal valid JPEG (1x1) padded with COM comment segments
        $data = base64_decode('/9j/4AAQSkZJRgABAQEAYABgAAD/2wBDAAgGBgcGBQgHBwcJCQgKDBQNDAsLDBkSEw8UHRofHh0aHBwgJC4nICIsIxwcKDcpLDAxNDQ0Hyc5PTgyPC4zNDL/wAALCAABAAEBAREA/8QAFAABAQAAAAAAAAAAAAAAAAAAAAX/xAAUEAEAAAAAAAAAAAAAAAAAAAAA/8QAFAEBAAAAAAAAAAAAAAAAAAAAA//EABQRAQAAAAAAAAAAAAAAAAAAAAD/2gAMAwEAAhEDEQA/AKgA/9k=');
    }
    // Pad to the minimum size using JPEG COM (comment) segments — spec-valid
    while (strlen($data) < $minBytes) {
        $need = min(16384, $minBytes - strlen($data) - 4);
        $com = "\xFF\xFE" . pack('n', strlen($need) + 2) . str_repeat('A', $need);
        // insert after the SOI+APP0 block (offset 20) to stay spec-compliant
        $data = substr($data, 0, 20) . $com . substr($data, 20);
    }
    return $data;
}
