<?php
/**
 * ─────────────────────────────────────────────────────────────────────────────
 * Head Educare — Admin Panel QA Test Suite
 * Verifies authentication, RBAC, leads CRUD, and upload security against the
 * live API. Standalone PHP CLI script (curl + JSON extension required).
 *
 * Usage:
 *   php tests/run_admin_tests.php [--base=https://headeducare.com]
 *                                 [--email=you@headeducare.com]
 *                                 [--password=YOUR_ADMIN_PASSWORD]
 *
 * Credentials default to env ADMIN_EMAIL / ADMIN_PASSWORD. If login fails,
 * the authenticated suites are marked SKIPPED and only the public/security
 * gate tests run. Exit code: 0 = all passed/skipped, 1 = at least one FAIL.
 * ─────────────────────────────────────────────────────────────────────────────
 */

error_reporting(E_ALL & ~E_DEPRECATED);
ini_set('display_errors', '1');

// ── Configuration ────────────────────────────────────────────────────────────
$BASE   = 'https://headeducare.com';
$EMAIL  = getenv('ADMIN_EMAIL') ?: '';
$PASS   = getenv('ADMIN_PASSWORD') ?: '';

foreach ($_SERVER['argv'] as $arg) {
    if (str_starts_with($arg, '--base='))    $BASE  = substr($arg, 7);
    if (str_starts_with($arg, '--email='))   $EMAIL = substr($arg, 8);
    if (str_starts_with($arg, '--password=')) $PASS = substr($arg, 11);
}
$BASE = rtrim($BASE, '/');

$JAR_DIR  = sys_get_temp_dir() . '/headeducare-qa-' . getmypid();
@mkdir($JAR_DIR, 0700, true);
$ADMIN_JAR     = "$JAR_DIR/admin.jar";
$COUNSELOR_JAR = "$JAR_DIR/counselor.jar";
$BF_JAR        = "$JAR_DIR/bf.jar";

// ── Runner state ─────────────────────────────────────────────────────────────
$PASS = 0; $FAIL = 0; $SKIP = 0;
$CURRENT_SECTION = '';

const GREEN  = "\033[32m";
const RED    = "\033[31m";
const YELLOW = "\033[33m";
const CYAN   = "\033[36m";
const GRAY   = "\033[90m";
const BOLD   = "\033[1m";
const RESET  = "\033[0m";

function section(string $title): void {
    global $CURRENT_SECTION;
    $CURRENT_SECTION = $title;
    echo "\n" . BOLD . CYAN . "── {$title} " . str_repeat('─', max(1, 62 - strlen($title))) . RESET . "\n";
}

function pass(string $name, string $note = ''): void {
    global $PASS; $PASS++;
    echo GREEN . "  ✓ PASS " . RESET . str_pad($name, 58) . GRAY . $note . RESET . "\n";
}

function fail(string $name, string $note = ''): void {
    global $FAIL; $FAIL++;
    echo RED . "  ✗ FAIL " . RESET . str_pad($name, 58) . RED . $note . RESET . "\n";
}

function skip(string $name, string $note = ''): void {
    global $SKIP; $SKIP++;
    echo YELLOW . "  ⚠ SKIP " . RESET . str_pad($name, 58) . YELLOW . $note . RESET . "\n";
}

function summary(): void {
    global $PASS, $FAIL, $SKIP;
    echo "\n" . BOLD . "════════ SUMMARY ══════════════════════════════════════\n" . RESET;
    printf("  %s%d passed%s   %s%d failed%s   %s%d skipped%s\n",
        GREEN, $PASS, RESET, $FAIL ? RED : GRAY, $FAIL, RESET, YELLOW, $SKIP, RESET);
    echo BOLD . "═══════════════════════════════════════════════════════\n" . RESET;
}

// ── HTTP helper (curl, cookie-jar aware) ─────────────────────────────────────
function http(string $method, string $url, ?string $jar = null, ?array $json = null, ?string $file = null): array {
    $ch = curl_init($url);
    $opts = [
        CURLOPT_CUSTOMREQUEST  => $method,
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT        => 60,
        CURLOPT_HEADER         => false,
        CURLOPT_SSL_VERIFYPEER => true,
    ];
    if ($jar) { $opts[CURLOPT_COOKIEJAR] = $jar; $opts[CURLOPT_COOKIEFILE] = $jar; }
    if ($json !== null) {
        $opts[CURLOPT_HTTPHEADER] = ['Content-Type: application/json'];
        $opts[CURLOPT_POSTFIELDS] = json_encode($json);
    }
    if ($file !== null) {
        $opts[CURLOPT_HTTPHEADER] = ['Accept: application/json'];
        $opts[CURLOPT_POSTFIELDS] = $file; // pre-built multipart CURLStringFile
    }
    curl_setopt_array($ch, $opts);
    $body = curl_exec($ch);
    $code = curl_getinfo($ch, CURLINFO_RESPONSE_CODE);
    $err  = curl_error($ch);
    curl_close($ch);
    if ($body === false) return ['code' => 0, 'body' => '{"error":"' . $err . '"}', 'json' => null];
    $json = json_decode($body, true);
    return ['code' => $code, 'body' => $body, 'json' => $json];
}

function check_response(array $r, string $name, int $expectedCode, ?callable $extra = null): bool {
    $ok = $r['code'] === $expectedCode;
    if ($ok && $extra) {
        $res = $extra($r);
        if ($res !== true) { fail($name, is_string($res) ? $res : 'extra assertion failed'); return false; }
    }
    $ok ? pass($name, "HTTP {$r['code']}") : fail($name, "expected {$expectedCode}, got {$r['code']} — " . substr($r['body'], 0, 120));
    return $ok;
}

// ── Tiny 64×64 PNG generator (no GD dependency for the test file itself) ────
function tiny_png(): string {
    // PNG signature + IHDR + IDAT(zlib deflate of 64 rows) + IEND — built via gzdeflate
    $w = 64; $h = 64;
    $raw = '';
    for ($y = 0; $y < $h; $y++) {
        $raw .= "\x00" . str_repeat("\x21\x4a\xb8", $w); // filter 0 + blue-ish pixels
    }
    $idat = gzdeflate($raw);
    $chunk = function (string $type, string $data): string {
        $c = $type . $data;
        return pack('N', strlen($data)) . $c . pack('N', crc32($c));
    };
    $ihdr = pack('N2C2', $w, $h, 8, 2); // 8-bit, truecolor
    return "\x89PNG\r\n\x1a\n" . $chunk('IHDR', $ihdr) . $chunk('IDAT', $idat) . $chunk('IEND', '');
}

echo BOLD . CYAN . "\n╔══════════════════════════════════════════════════════╗" . RESET . "\n";
echo BOLD . CYAN . "║  HEAD EDUCARE — ADMIN PANEL QA TEST SUITE            ║" . RESET . "\n";
echo BOLD . CYAN . "╚══════════════════════════════════════════════════════╝" . RESET . "\n";
echo GRAY . "  Target: {$BASE}\n  Started: " . date('Y-m-d H:i:s') . RESET . "\n";

// ── 0. CONNECTIVITY ──────────────────────────────────────────────────────────
section('0. CONNECTIVITY');
$r = http('GET', "{$BASE}/api/auth.php");
check_response($r, 'API reachable (GET /api/auth.php)', 200, function ($r) {
    return isset($r['json']['authenticated']) ? true : 'missing authenticated field';
});

// ── 1. AUTHENTICATION & SECURITY ─────────────────────────────────────────────
section('1. AUTHENTICATION & SECURITY');

$r = http('GET', "{$BASE}/api/leads.php");
check_response($r, 'Unauthenticated leads access rejected', 401, function ($r) {
    return ($r['json']['error'] ?? '') !== '' ? true : 'error message missing';
});

$r = http('GET', "{$BASE}/api/users.php");
check_response($r, 'Unauthenticated users access rejected', 401);

$r = http('GET', "{$BASE}/api/audit.php");
check_response($r, 'Unauthenticated audit access rejected', 401);

$r = http('POST', "{$BASE}/api/auth.php", null, ['email' => 'qa-nobody@headeducare.com', 'password' => 'WrongPass123']);
check_response($r, 'Invalid credentials rejected (no enumeration)', 401, function ($r) {
    return ($r['json']['error'] ?? '') === 'Invalid email or password' ? true : 'unexpected error text';
});

$r = http('POST', "{$BASE}/api/auth.php", null, ['email' => 'not-an-email', 'password' => 'x']);
check_response($r, 'Malformed email rejected', 400);

// Login with admin credentials
$loggedIn = false;
if ($EMAIL === '' || $PASS === '') {
    skip('Admin login (valid credentials)', 'no --email/--password given — authenticated suites will be skipped');
} else {
$r = http('POST', "{$BASE}/api/auth.php", $ADMIN_JAR, ['email' => $EMAIL, 'password' => $PASS]);
if ($r['code'] === 200 && ($r['json']['user']['role'] ?? '') === 'super_admin') {
    pass('Admin login (valid credentials)', 'role=' . $r['json']['user']['role'] . ', last_login=' . ($r['json']['user']['last_login_at'] ?: 'first'));
    $loggedIn = true;
    } elseif ($r['code'] === 401) {
        skip('Admin login (valid credentials)', 'credentials rejected — check email/password');
    } else {
        fail('Admin login (valid credentials)', "HTTP {$r['code']} — " . substr($r['body'], 0, 120));
    }
}

if ($loggedIn) {
    $r = http('GET', "{$BASE}/api/auth.php", $ADMIN_JAR);
    check_response($r, 'Session persists across requests (cookie jar)', 200, function ($r) {
        return ($r['json']['authenticated'] ?? false) === true ? true : 'not authenticated';
    });

    // Brute-force lockout — against a DEDICATED throwaway account, never the
    // real admin (locking it would lock the operator out for 15 minutes)
    $rand = bin2hex(random_bytes(3));
    $bfEmail = "qa.bf.{$rand}@headeducare.com";
    $bfPass  = 'BF-' . bin2hex(random_bytes(8));
    $r = http('POST', "{$BASE}/api/users.php?action=create", $ADMIN_JAR,
        ['username' => "qa.bf.{$rand}", 'full_name' => 'QA Brute Force', 'email' => $bfEmail, 'password' => $bfPass, 'role' => 'editor']);
    $bfCreated = check_response($r, 'Dedicated brute-force account created', 200, function ($r) {
        return ($r['json']['success'] ?? false) ? true : 'success flag missing';
    });

    if ($bfCreated) {
        // 3 wrong attempts → 4th is 429
        $locked = false;
        for ($i = 1; $i <= 3; $i++) {
            $r = http('POST', "{$BASE}/api/auth.php", $BF_JAR, ['email' => $bfEmail, 'password' => 'wrong-' . $i]);
            if ($r['code'] === 429) { $locked = true; break; }
            if ($r['code'] !== 401) break;
        }
        $locked ? pass('3 failed attempts trigger account lockout', 'attempts used: ' . min($i, 3))
                : fail('3 failed attempts trigger account lockout', 'no 429 received');
        $r = http('POST', "{$BASE}/api/auth.php", $BF_JAR, ['email' => $bfEmail, 'password' => $bfPass]);
        if ($r['code'] === 429) {
            pass('Locked account returns 429 even with CORRECT password', $r['json']['error'] ?? '');
        } else {
            fail('Locked account returns 429 even with CORRECT password', "HTTP {$r['code']}");
        }
        // Unlock via super_admin password reset (clears lockout + counters)
        $users = http('GET', "{$BASE}/api/users.php", $ADMIN_JAR)['json']['users'] ?? [];
        $bfId = null;
        foreach ($users as $u) if ($u['email'] === $bfEmail) $bfId = $u['id'];
        if ($bfId) {
            $r = http('POST', "{$BASE}/api/users.php?action=reset_password", $ADMIN_JAR, ['user_id' => $bfId, 'password' => $bfPass]);
            $r['code'] === 200 ? pass('Super admin unlock via password reset (clears lockout)', "user #{$bfId}")
                               : fail('Super admin unlock via password reset', "HTTP {$r['code']}");
        }
    }

    // Session expiration (12h) — verified by design; cannot fast-forward clock
    skip('12-hour session expiration', 'absolute login_time expiry — verified in auth_check.php:22 (time-based, not testable without clock control)');
}

// ── 2. USER MANAGEMENT & RBAC ────────────────────────────────────────────────
section('2. USER MANAGEMENT & RBAC');
if (!$loggedIn) {
    for ($i = 0; $i < 12; $i++) skip('RBAC tests', 'skipped — admin login required');
    $rand = null;
} else {
    $rand = bin2hex(random_bytes(3));
    $cEmail = "qa.counselor.{$rand}@headeducare.com";
    $cPass  = 'QA-' . bin2hex(random_bytes(8));

    $r = http('POST', "{$BASE}/api/users.php?action=create", $ADMIN_JAR,
        ['username' => "qa.counselor.{$rand}", 'full_name' => 'QA Counselor', 'email' => $cEmail, 'password' => $cPass, 'role' => 'counselor']);
    $counselorCreated = check_response($r, 'Create counselor account (super_admin)', 200, function ($r) {
        return ($r['json']['success'] ?? false) && ($r['json']['user']['role'] ?? '') === 'counselor' ? true : 'shape/role mismatch';
    });
    $counselorId = $r['json']['user']['id'] ?? null;

    $r = http('POST', "{$BASE}/api/users.php?action=create", $ADMIN_JAR,
        ['username' => "qa.counselor.{$rand}", 'full_name' => 'Dup', 'email' => $cEmail, 'password' => $cPass, 'role' => 'counselor']);
    check_response($r, 'Duplicate username rejected', 409, function ($r) {
        return ($r['json']['error'] ?? '') === 'Username already taken' ? true : 'unexpected message';
    });

    $r = http('POST', "{$BASE}/api/users.php?action=create", $ADMIN_JAR,
        ['username' => "qa.dupe.{$rand}", 'full_name' => 'Dup', 'email' => $cEmail, 'password' => $cPass, 'role' => 'counselor']);
    check_response($r, 'Duplicate email rejected', 409, function ($r) {
        return ($r['json']['error'] ?? '') === 'Email already taken' ? true : 'unexpected message';
    });

    // Counselor session
    $r = http('POST', "{$BASE}/api/auth.php", $COUNSELOR_JAR, ['email' => $cEmail, 'password' => $cPass]);
    check_response($r, 'Counselor login', 200, function ($r) {
        return ($r['json']['user']['role'] ?? '') === 'counselor' ? true : 'role mismatch';
    });

    $r = http('DELETE', "{$BASE}/api/leads.php?id=99999999", $COUNSELOR_JAR);
    check_response($r, 'Counselor forbidden from DELETE leads', 403);

    $r = http('POST', "{$BASE}/api/settings.php", $COUNSELOR_JAR, ['partner_universities' => 'X']);
    check_response($r, 'Counselor forbidden from POST settings', 403);

    $r = http('POST', "{$BASE}/api/users.php?action=create", $COUNSELOR_JAR,
        ['username' => 'nope', 'full_name' => 'Nope', 'email' => "nope.{$rand}@headeducare.com", 'password' => 'nope123', 'role' => 'admin']);
    check_response($r, 'Counselor forbidden from creating users', 403);

    $r = http('GET', "{$BASE}/api/audit.php", $COUNSELOR_JAR);
    check_response($r, 'Counselor forbidden from audit log', 403);

    $r = http('GET', "{$BASE}/api/leads.php", $COUNSELOR_JAR);
    check_response($r, 'Counselor allowed to read leads', 200, function ($r) {
        return is_array($r['json']) ? true : 'leads list missing';
    });
}

// ── 3. LEADS MANAGER CRUD (super_admin) ──────────────────────────────────────
section('3. LEADS MANAGER CRUD');
if (!$loggedIn) {
    for ($i = 0; $i < 6; $i++) skip('Leads CRUD tests', 'skipped — admin login required');
} else {
    $r = http('POST', "{$BASE}/api/contacts.php", $ADMIN_JAR, [
        'name' => 'QA LEAD — TEST SUITE', 'email' => "qa.suite.{$rand}@headeducare.com",
        'phone' => '+8801700000000', 'message' => 'Automated QA suite lead. Safe to delete.',
        'country_interest' => 'QA Country', 'service_interest' => 'QA Service',
    ]);
    $leadCreated = check_response($r, 'Create test lead via admin contact add', 201, function ($r) {
        return isset($r['json']['lead_id']) ? true : 'lead_id missing';
    });
    $contactId = $r['json']['contact_id'] ?? null;
    $leadId    = $r['json']['lead_id'] ?? null;

    $r = http('GET', "{$BASE}/api/leads.php", $ADMIN_JAR);
    $leadsOk = check_response($r, 'Fetch leads list', 200, function ($r) use ($leadId) {
        foreach ($r['json'] as $l) if ($l['id'] == $leadId && isset($l['version'])) return true;
        return 'test lead missing or version column absent';
    });
    $leadRow = null;
    foreach (($leadsOk ? $r['json'] : []) as $l) if ($l['id'] == $leadId) $leadRow = $l;

    // Status update with the version the admin saw
    $r = http('POST', "{$BASE}/api/leads.php?action=update_status", $ADMIN_JAR,
        ['id' => $leadId, 'status' => 'contacted', 'version' => $leadRow['version'] ?? 0]);
    check_response($r, 'Update lead status → contacted (with version)', 200);

    // Optimistic locking: stale version must be rejected with 409
    $r = http('POST', "{$BASE}/api/leads.php?action=update_status", $ADMIN_JAR,
        ['id' => $leadId, 'status' => 'in_progress', 'version' => ($leadRow['version'] ?? 1) - 1]);
    check_response($r, 'Optimistic locking: stale version rejected', 409, function ($r) {
        return (($r['json']['error'] ?? '') !== '' && isset($r['json']['latest_status'])) ? true : 'conflict payload missing';
    });

    // Delete lead (super_admin) + cleanup contact
    $r = http('DELETE', "{$BASE}/api/leads.php?id={$leadId}", $ADMIN_JAR);
    check_response($r, 'Delete test lead', 200);

    $r = http('DELETE', "{$BASE}/api/contacts.php?id={$contactId}", $ADMIN_JAR);
    check_response($r, 'Delete test contact (cleanup)', 200);
}

// ── 4. IMAGE UPLOAD & PUBLIC SERVING ─────────────────────────────────────────
section('4. IMAGE UPLOAD & PUBLIC SERVING');
$pngFile = new CURLStringFile(tiny_png(), 'qa-test.png', 'image/png');
if (!$loggedIn) {
    for ($i = 0; $i < 4; $i++) skip('Upload tests', 'skipped — admin login required');
} else {
    $r = http('POST', "{$BASE}/api/upload.php?label=qa-suite&w=256&h=144", $COUNSELOR_JAR, null, $pngFile);
    $upOk = check_response($r, 'Upload valid PNG (counselor session)', 200, function ($r) {
        return ($r['json']['url'] ?? '') !== '' ? true : 'url missing';
    });
    if ($upOk) {
        $url = $r['json']['url'];
        $pub = http('GET', $url);
        check_response($pub, 'Uploaded image publicly served', 200, function ($pub) {
            return (str_starts_with($pub['body'], 'RIFF') || str_contains(strtolower($pub['body']), 'webp')) ? true : 'not a webp payload';
        });
    }

    // Malicious extensions — finfo rejects by CONTENT, API returns 415
    $exe = new CURLStringFile("MZ\x90\x00fakebinary", 'payload.exe', 'application/octet-stream');
    $r = http('POST', "{$BASE}/api/upload.php", $COUNSELOR_JAR, null, $exe);
    check_response($r, '.exe upload rejected', 415, function ($r) {
        return ($r['json']['error'] ?? '') !== '' ? true : 'error message missing';
    });

    $php = new CURLStringFile("<?php echo 'pwned';", 'shell.php', 'application/x-php');
    $r = http('POST', "{$BASE}/api/upload.php", $COUNSELOR_JAR, null, $php);
    check_response($r, '.php upload rejected', 415, function ($r) {
        return ($r['json']['error'] ?? '') !== '' ? true : 'error message missing';
    });
}

// ── USER CLEANUP (also exercises delete + disable) ───────────────────────────
section('USER CLEANUP (exercises delete/disable endpoints)');
if ($loggedIn && $rand) {
    $users = http('GET', "{$BASE}/api/users.php", $ADMIN_JAR)['json']['users'] ?? [];
    $byEmail = [];
    foreach ($users as $u) $byEmail[$u['email']] = $u;

    // disable counselor (toggle_active)
    if (isset($byEmail[$cEmail])) {
        $r = http('POST', "{$BASE}/api/users.php?action=toggle_active", $ADMIN_JAR, ['user_id' => $byEmail[$cEmail]['id']]);
        check_response($r, 'Disable counselor account (toggle_active)', 200, function ($r) {
            return ($r['json']['is_active'] ?? true) === false ? true : 'is_active not flipped';
        });
    }
    // delete counselor + brute-force account
    foreach ([$cEmail, ($bfEmail ?? '')] as $del) {
        if ($del && isset($byEmail[$del])) {
            $r = http('POST', "{$BASE}/api/users.php?action=delete", $ADMIN_JAR, ['user_id' => $byEmail[$del]['id']]);
            check_response($r, "Delete user {$del}", 200);
        }
    }
    // self-delete prevention
    $me = $byEmail[$EMAIL] ?? null;
    if ($me) {
        $r = http('POST', "{$BASE}/api/users.php?action=delete", $ADMIN_JAR, ['user_id' => $me['id']]);
        check_response($r, 'Self-deletion prevented', 400);
    }
} else {
    for ($i = 0; $i < 4; $i++) skip('User cleanup', 'skipped — admin login required');
}

@unlink($ADMIN_JAR); @unlink($COUNSELOR_JAR); @unlink($BF_JAR);
@rmdir($JAR_DIR);

summary();
exit($FAIL > 0 ? 1 : 0);
