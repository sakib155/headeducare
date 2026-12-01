<?php
// ─────────────────────────────────────────────────────────────────────────────
// Input normalization for public submission endpoints.
//
// Stored-XSS strategy (OWASP): normalize input here (strip tags, control
// chars, length caps) and ENCODE ON OUTPUT at every render path — React
// escapes by default and every mail template uses htmlspecialchars(). We do
// NOT htmlspecialchar() on input: that would double-encode emails and the
// admin table (React would display &amp;#39; instead of ').
// ─────────────────────────────────────────────────────────────────────────────

function sanitize_text(?string $value, int $maxLen = 200): string
{
    $v = (string) $value;
    $v = str_replace("\0", '', $v);                                        // null bytes
    $v = preg_replace('#<script\b[^>]*>.*?</script>#is', ' ', $v);        // script blocks out (incl. content)
    $v = preg_replace('#<style\b[^>]*>.*?</style>#is', ' ', $v);          // style blocks out (incl. content)
    $v = preg_replace('#<[^>]*\son\w+\s*=#is', '<', $v);                 // neuter inline event handlers
    $v = strip_tags($v);                                                   // remaining tags out
    $v = preg_replace('/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/u', '', $v);      // control chars out
    $v = trim($v);
    return mb_substr($v, 0, $maxLen);
}
