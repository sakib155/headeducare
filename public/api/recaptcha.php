<?php

require_once __DIR__ . '/log_helper.php';
// ─────────────────────────────────────────────────────────────────────────────
// reCAPTCHA v3 server-side verification.
// Fail-closed on explicit verification failures (bot / low score / wrong
// action); fail-open only when Google itself is unreachable, so a transient
// network problem can never eat real leads. Every outcome is logged.
// ─────────────────────────────────────────────────────────────────────────────

function verify_recaptcha(string $token, string $expectedAction = 'submit'): array
{
    if ($token === '') {
        log_notify('[recaptcha] rejected: missing token');
        return ['ok' => false, 'reason' => 'missing token'];
    }

    $ch = curl_init('https://www.google.com/recaptcha/api/siteverify');
    curl_setopt_array($ch, [
        CURLOPT_POST => true,
        CURLOPT_POSTFIELDS => http_build_query([
            'secret' => RECAPTCHA_SECRET_KEY,
            'response' => $token,
        ]),
        CURLOPT_RETURNTRANSFER => true,
        CURLOPT_TIMEOUT => 10,
        CURLOPT_CONNECTTIMEOUT => 5,
    ]);
    $body = curl_exec($ch);
    $curlErr = curl_error($ch);
    curl_close($ch);

    if ($body === false) {
        // Fail-open: unreachable verifier must not block real leads
        log_notify('[recaptcha] verifier unreachable, fail-open: ' . $curlErr);
        return ['ok' => true, 'reason' => 'fail-open (verifier unreachable)'];
    }

    $data = json_decode((string) $body, true);
    if (!is_array($data)) {
        log_notify('[recaptcha] rejected: malformed verifier response');
        return ['ok' => false, 'reason' => 'malformed response'];
    }

    $score = isset($data['score']) ? (float) $data['score'] : null;
    $action = isset($data['action']) ? (string) $data['action'] : null;

    if (empty($data['success'])) {
        $codes = implode(',', (array) ($data['error-codes'] ?? []));
        log_notify('[recaptcha] rejected: success=false (' . $codes . ')');
        return ['ok' => false, 'reason' => 'verification failed: ' . $codes];
    }
    if ($action !== null && $action !== $expectedAction) {
        log_notify('[recaptcha] rejected: action mismatch (' . $action . ' != ' . $expectedAction . ')');
        return ['ok' => false, 'reason' => 'action mismatch'];
    }
    if ($score !== null && $score < 0.5) {
        log_notify('[recaptcha] rejected: score too low (' . $score . ')');
        return ['ok' => false, 'reason' => 'score too low'];
    }

    log_notify('[recaptcha] passed (score ' . ($score ?? 'n/a') . ')');
    return ['ok' => true, 'reason' => 'ok', 'score' => $score];
}
