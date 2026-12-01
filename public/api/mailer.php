<?php

require_once __DIR__ . '/log_helper.php';
// ─────────────────────────────────────────────────────────────────────────────
// Lead email notification — sends submitted consultation details to the
// configured recipient via cPanel SMTP (PHPMailer, vendored in lib/phpmailer).
// Failures are logged to the PHP error log and NEVER break the form response:
// leads.php still returns 201 to the visitor even if SMTP is down.
// ─────────────────────────────────────────────────────────────────────────────

require_once __DIR__ . '/lib/phpmailer/PHPMailer.php';
require_once __DIR__ . '/lib/phpmailer/SMTP.php';
require_once __DIR__ . '/lib/phpmailer/Exception.php';
require_once __DIR__ . '/smtp_config.php';

function lead_email_esc(?string $v): string
{
    return htmlspecialchars((string) $v, ENT_QUOTES, 'UTF-8');
}

function build_lead_email_html(array $l): string
{
    date_default_timezone_set('Asia/Dhaka');
    $submitted = date('d M Y, h:i A');
    $name = lead_email_esc($l['name'] ?? '');
    $phone = lead_email_esc($l['phone'] ?? '');
    $email = lead_email_esc($l['email'] ?? '');
    $dest = lead_email_esc(trim(($l['country_interest'] ?? '') . (!empty($l['service_interest']) ? ' — ' . $l['service_interest'] : '')));
    $msg = nl2br(lead_email_esc($l['message'] ?? ''));
    $contactPref = lead_email_esc($l['preferred_contact'] ?? '');
    $slot = lead_email_esc(trim(($l['preferred_date'] ?? '') . (!empty($l['preferred_time']) ? ' ' . $l['preferred_time'] : '')));

    $row = function (string $label, string $value) use ($msg): string {
        if ($value === '' || $value === '<br />' || $value === '<br/>') {
            $value = '<span style="color:#94a3b8;">—</span>';
        }
        $align = $label === 'Message / Inquiries' ? ' style="padding:8px 0 0;"' : '';
        return '<tr>'
            . '<td' . ($label === 'Message / Inquiries' ? ' valign="top"' : '') . ' style="padding:8px 14px 8px 0;color:#64748b;font-size:13px;width:190px;white-space:nowrap;">' . $label . '</td>'
            . '<td style="padding:8px 0;color:#1a1a1a;font-size:14px;' . ($label === 'Message / Inquiries' ? '' : '') . '">' . $value . '</td>'
            . '</tr>';
    };

    $rows = ''
        . $row('Full Name', $name)
        . $row('Phone / WhatsApp', '<a href="tel:' . preg_replace('/[^0-9+]/', '', $phone) . '" style="color:#204276;text-decoration:none;">' . $phone . '</a>')
        . $row('Email Address', '<a href="mailto:' . $email . '" style="color:#204276;text-decoration:none;">' . $email . '</a>')
        . $row('Destination / Course', $dest)
        . (!empty($contactPref) ? $row('Preferred Contact Method', $contactPref) : '')
        . (!empty($slot) ? $row('Preferred Schedule', $slot) : '')
        . $row('Message / Inquiries', $msg)
        . $row('Submitted', $submitted);

    return '<!DOCTYPE html>'
        . '<html><body style="margin:0;padding:0;background:#f2f2f2;font-family:Arial,Helvetica,sans-serif;">'
        . '<div style="max-width:600px;margin:24px auto;background:#ffffff;border:1px solid #e3e6eb;border-radius:8px;overflow:hidden;">'
        . '<div style="background:#204276;padding:20px 28px;">'
        . '<div style="color:#ffffff;font-size:18px;font-weight:bold;">Head Educare</div>'
        . '<div style="color:#cfe0f2;font-size:13px;margin-top:4px;">New Consultation Inquiry</div>'
        . '</div>'
        . '<div style="padding:24px 28px 28px;">'
        . '<p style="margin:0 0 16px;color:#1a1a1a;font-size:15px;">A visitor just submitted the consultation form on <strong>headeducare.com</strong>:</p>'
        . '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;background:#f8fafc;border:1px solid #e3e6eb;border-radius:6px;">' . $rows . '</table>'
        . '<p style="margin:20px 0 0;color:#64748b;font-size:12px;">Lead #' . lead_email_esc((string) ($l['lead_id'] ?? '')) . ' — also visible in the admin panel (<a href="https://headeducare.com/admin" style="color:#204276;">headeducare.com/admin</a>).</p>'
        . '</div>'
        . '<div style="background:#f8fafc;padding:14px 28px;border-top:1px solid #e3e6eb;color:#94a3b8;font-size:11px;">This is an automatic notification from the Head Educare website contact form.</div>'
        . '</div></body></html>';
}

function build_lead_email_text(array $l): string
{
    date_default_timezone_set('Asia/Dhaka');
    $lines = [
        'New Consultation Inquiry - Head Educare',
        str_repeat('-', 40),
        'Full Name: ' . ($l['name'] ?? ''),
        'Phone / WhatsApp: ' . ($l['phone'] ?? ''),
        'Email Address: ' . ($l['email'] ?? ''),
        'Destination / Course: ' . trim(($l['country_interest'] ?? '') . (!empty($l['service_interest']) ? ' — ' . $l['service_interest'] : '')),
        'Preferred Contact: ' . ($l['preferred_contact'] ?? ''),
        'Preferred Schedule: ' . trim(($l['preferred_date'] ?? '') . ' ' . ($l['preferred_time'] ?? '')),
        'Message / Inquiries: ' . ($l['message'] ?? ''),
        'Submitted: ' . date('d M Y, h:i A'),
        'Lead #' . ($l['lead_id'] ?? ''),
    ];
    return implode("\n", array_filter($lines, fn ($x) => $x !== ''));
}

function smtp_send(string $to, string $subject, string $html, string $alt): bool
{
    $mail = new PHPMailer\PHPMailer\PHPMailer(true);
    try {
        if (SMTP_PASS !== '') {
            $mail->isSMTP();
            $mail->Host = SMTP_HOST;
            $mail->Port = SMTP_PORT;
            $mail->SMTPAuth = true;
            $mail->Username = SMTP_USER;
            $mail->Password = SMTP_PASS;
            $mail->SMTPSecure = SMTP_SECURE === 'ssl'
                ? PHPMailer\PHPMailer\PHPMailer::ENCRYPTION_SMTPS
                : PHPMailer\PHPMailer\PHPMailer::ENCRYPTION_STARTTLS;
        } else {
            $mail->isMail();
        }
        $mail->CharSet = 'UTF-8';
        $mail->Timeout = 15;

        $mail->setFrom(MAIL_FROM, MAIL_FROM_NAME);
        $mail->addAddress($to);
        $mail->Subject = $subject;
        $mail->isHTML(true);
        $mail->Body = $html;
        $mail->AltBody = $alt;

        return $mail->send();
    } catch (Throwable $e) {
        log_notify('[mailer] send to ' . $to . ' failed: ' . $e->getMessage());
        return false;
    }
}

function mail_shell(string $innerTitle, string $innerSubtitle, string $contentHtml): string
{
    return '<!DOCTYPE html><html><body style="margin:0;padding:0;background:#f2f2f2;font-family:Arial,Helvetica,sans-serif;">'
        . '<div style="max-width:560px;margin:24px auto;background:#ffffff;border:1px solid #e3e6eb;border-radius:8px;overflow:hidden;">'
        . '<div style="background:#204276;padding:20px 28px;"><div style="color:#ffffff;font-size:18px;font-weight:bold;">Head Educare</div>'
        . '<div style="color:#cfe0f2;font-size:13px;margin-top:4px;">' . $innerSubtitle . '</div></div>'
        . '<div style="padding:28px;">' . $contentHtml . '</div>'
        . '<div style="background:#f8fafc;padding:14px 28px;border-top:1px solid #e3e6eb;color:#94a3b8;font-size:11px;">Automated message from the Head Educare admin portal.</div>'
        . '</div></body></html>';
}

function send_welcome_email(string $toEmail, string $fullName, string $role, string $tempPassword): bool
{
    date_default_timezone_set('Asia/Dhaka');
    $roleLabel = $role === 'super_admin' ? 'Super Admin' : ($role === 'counselor' ? 'Counselor' : 'Editor');
    $portal = 'https://headeducare.com/admin';
    $content = '<p style="margin:0 0 14px;color:#1a1a1a;font-size:15px;">Hello <strong>' . htmlspecialchars($fullName, ENT_QUOTES) . '</strong>, welcome to the Head Educare team! A staff account has been created for you in our admin portal.</p>'
        . '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;background:#f8fafc;border:1px solid #e3e6eb;border-radius:6px;margin:0 0 20px;">'
        . '<tr><td style="padding:10px 16px;color:#64748b;font-size:13px;width:160px;">Assigned Role</td><td style="padding:10px 0;color:#1a1a1a;font-size:14px;font-weight:bold;">' . htmlspecialchars($roleLabel, ENT_QUOTES) . '</td></tr>'
        . '<tr><td style="padding:10px 16px;color:#64748b;font-size:13px;">Login Portal</td><td style="padding:10px 0;font-size:14px;"><a href="' . $portal . '" style="color:#204276;text-decoration:none;">' . $portal . '</a></td></tr>'
        . '<tr><td style="padding:10px 16px;color:#64748b;font-size:13px;">Login Email</td><td style="padding:10px 0;color:#1a1a1a;font-size:14px;">' . htmlspecialchars($toEmail, ENT_QUOTES) . '</td></tr>'
        . '<tr><td style="padding:10px 16px;color:#64748b;font-size:13px;">Temporary Password</td><td style="padding:10px 0;color:#1a1a1a;font-size:14px;font-family:monospace;font-weight:bold;">' . htmlspecialchars($tempPassword, ENT_QUOTES) . '</td></tr>'
        . '</table>'
        . '<div style="background:#fff7ed;border:1px solid #fdba74;border-radius:6px;padding:14px 16px;margin:0 0 6px;">'
        . '<p style="margin:0;color:#9a3412;font-size:13px;"><strong>Security note:</strong> Please log in and update your password immediately in <strong>Account Settings</strong>. This temporary password will be needed only once.</p>'
        . '</div>';
    return smtp_send(
        $toEmail,
        'Your Staff Account Has Been Created - Head Educare Admin',
        mail_shell('Welcome Aboard', 'Your staff account is ready', $content),
        "Welcome to the Head Educare team!\n\nLogin portal: {$portal}\nLogin email: {$toEmail}\nTemporary password: {$tempPassword}\n\nPlease log in and update your password immediately in Account Settings."
    );
}

function send_email_change_code(string $toEmail, string $code): bool
{
    date_default_timezone_set('Asia/Dhaka');
    $content = '<p style="margin:0 0 14px;color:#1a1a1a;font-size:15px;">Use this verification code to confirm your new admin email address. It expires in <strong>10 minutes</strong>:</p>'
        . '<div style="text-align:center;margin:0 0 20px;"><span style="display:inline-block;background:#f8fafc;border:1px solid #e3e6eb;border-radius:8px;padding:14px 28px;font-size:30px;font-weight:bold;letter-spacing:10px;color:#204276;">' . htmlspecialchars($code) . '</span></div>'
        . '<p style="margin:0;color:#64748b;font-size:13px;">If you did not request this change, do NOT enter the code — your current email remains active.</p>';
    return smtp_send(
        $toEmail,
        'Head Educare — Email Change Verification Code',
        mail_shell('Email Change Verification', 'Verify your new email address', $content),
        "Head Educare email change verification code: " . $code . " (valid 10 minutes). If you did not request this, ignore this email."
    );
}

function send_email_change_notice(string $oldEmail, string $newEmail): bool
{
    date_default_timezone_set('Asia/Dhaka');
    $content = '<p style="margin:0 0 14px;color:#1a1a1a;font-size:15px;">The email address for your Head Educare admin account was changed:</p>'
        . '<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;background:#f8fafc;border:1px solid #e3e6eb;border-radius:6px;">'
        . '<tr><td style="padding:10px 16px;color:#64748b;font-size:13px;width:120px;">Previous email</td><td style="padding:10px 0;color:#1a1a1a;font-size:14px;">' . htmlspecialchars($oldEmail) . '</td></tr>'
        . '<tr><td style="padding:10px 16px;color:#64748b;font-size:13px;">New email</td><td style="padding:10px 0;color:#1a1a1a;font-size:14px;">' . htmlspecialchars($newEmail) . '</td></tr>'
        . '<tr><td style="padding:10px 16px;color:#64748b;font-size:13px;">Changed at</td><td style="padding:10px 0;color:#1a1a1a;font-size:14px;">' . date('d M Y, h:i A') . '</td></tr>'
        . '</table>'
        . '<p style="margin:16px 0 0;color:#64748b;font-size:13px;">If you did not make this change, contact your administrator immediately.</p>';
    return smtp_send(
        $oldEmail,
        'Security Notice: Your Admin Email Was Changed',
        mail_shell('Security Notice', 'Your admin email was changed', $content),
        "Head Educare security notice: your admin email was changed from {$oldEmail} to {$newEmail} on " . date('d M Y, h:i A') . ". If this was not you, contact your administrator immediately."
    );
}

function send_password_alert_email(string $toEmail, string $ip): bool
{
    date_default_timezone_set('Asia/Dhaka');
    $when = date('d M Y, h:i A');
    $content = '<p style="margin:0 0 14px;color:#1a1a1a;font-size:15px;">Your Head Educare admin password was successfully updated on <strong>' . $when . '</strong> from IP <strong>' . htmlspecialchars($ip) . '</strong>.</p>'
        . '<p style="margin:0 0 14px;color:#1a1a1a;font-size:15px;">If you did not make this change, please contact your administrator immediately.</p>'
        . '<p style="margin:0;color:#64748b;font-size:13px;">As a precaution, all other devices signed in to this account have been logged out.</p>';
    return smtp_send(
        $toEmail,
        'Security Alert: Your Admin Password Was Changed',
        mail_shell('Security Alert', 'Your admin password was changed', $content),
        "SECURITY ALERT: Your Head Educare admin password was successfully updated on {$when} from IP {$ip}. If you did not make this change, please contact your administrator immediately."
    );
}

function send_password_reset_email(string $email, string $resetUrl): bool
{
    $mail = new PHPMailer\PHPMailer\PHPMailer(true);
    try {
        if (SMTP_PASS !== '') {
            $mail->isSMTP();
            $mail->Host = SMTP_HOST;
            $mail->Port = SMTP_PORT;
            $mail->SMTPAuth = true;
            $mail->Username = SMTP_USER;
            $mail->Password = SMTP_PASS;
            $mail->SMTPSecure = SMTP_SECURE === 'ssl'
                ? PHPMailer\PHPMailer\PHPMailer::ENCRYPTION_SMTPS
                : PHPMailer\PHPMailer\PHPMailer::ENCRYPTION_STARTTLS;
        } else {
            $mail->isMail();
        }
        $mail->CharSet = 'UTF-8';
        $mail->Timeout = 15;

        $mail->setFrom(MAIL_FROM, MAIL_FROM_NAME);
        $mail->addAddress($email);
        $mail->Subject = 'Head Educare — Password Reset Request';
        $mail->isHTML(true);

        $body = '<!DOCTYPE html><html><body style="margin:0;padding:0;background:#f2f2f2;font-family:Arial,Helvetica,sans-serif;">'
            . '<div style="max-width:560px;margin:24px auto;background:#ffffff;border:1px solid #e3e6eb;border-radius:8px;overflow:hidden;">'
            . '<div style="background:#204276;padding:20px 28px;"><div style="color:#ffffff;font-size:18px;font-weight:bold;">Head Educare</div>'
            . '<div style="color:#cfe0f2;font-size:13px;margin-top:4px;">Password Reset Request</div></div>'
            . '<div style="padding:28px;">'
            . '<p style="margin:0 0 14px;color:#1a1a1a;font-size:15px;">We received a request to reset the password for your admin account. This link is valid for <strong>1 hour</strong>:</p>'
            . '<p style="margin:0 0 20px;"><a href="' . htmlspecialchars($resetUrl, ENT_QUOTES) . '" style="display:inline-block;background:#204276;color:#ffffff;text-decoration:none;font-weight:bold;padding:12px 24px;border-radius:3px;">Reset My Password</a></p>'
            . '<p style="margin:0 0 6px;color:#64748b;font-size:13px;">Or copy this link into your browser:</p>'
            . '<p style="margin:0 0 18px;word-break:break-all;color:#204276;font-size:13px;">' . htmlspecialchars($resetUrl, ENT_QUOTES) . '</p>'
            . '<p style="margin:0;color:#64748b;font-size:13px;">If you did not request this, you can safely ignore this email — your password will not change.</p>'
            . '</div>'
            . '<div style="background:#f8fafc;padding:14px 28px;border-top:1px solid #e3e6eb;color:#94a3b8;font-size:11px;">Automated message from the Head Educare admin portal.</div>'
            . '</div></body></html>';
        $mail->Body = $body;
        $mail->AltBody = "Head Educare password reset:\n\nOpen this link within 1 hour to set a new password:\n" . $resetUrl . "\n\nIf you did not request this, ignore this email.";

        $sent = $mail->send();
        log_notify('[mailer] password reset email sent to ' . $email);
        return $sent;
    } catch (Throwable $e) {
        log_notify('[mailer] password reset email FAILED for ' . $email . ': ' . $e->getMessage());
        return false;
    }
}

function send_lead_notification(array $l): bool
{
    $mail = new PHPMailer\PHPMailer\PHPMailer(true);
    try {
        if (SMTP_PASS !== '') {
            // Authenticated SMTP (cPanel mailbox on port 465/587)
            $mail->isSMTP();
            $mail->Host = SMTP_HOST;
            $mail->Port = SMTP_PORT;
            $mail->SMTPAuth = true;
            $mail->Username = SMTP_USER;
            $mail->Password = SMTP_PASS;
            $mail->SMTPSecure = SMTP_SECURE === 'ssl'
                ? PHPMailer\PHPMailer\PHPMailer::ENCRYPTION_SMTPS
                : PHPMailer\PHPMailer\PHPMailer::ENCRYPTION_STARTTLS;
        } else {
            // Local MTA (cPanel Exim) — no credentials required on shared hosting
            $mail->isMail();
        }
        $mail->CharSet = 'UTF-8';
        $mail->Timeout = 15;

        $mail->setFrom(MAIL_FROM, MAIL_FROM_NAME);
        $mail->addAddress(MAIL_NOTIFY_TO);
        if (!empty($l['email'])) {
            $mail->addReplyTo($l['email'], $l['name'] ?? '');
        }

        $mail->Subject = 'New Consultation Inquiry from ' . ($l['name'] ?? 'Visitor') . ' - Head Educare';
        $mail->isHTML(true);
        $mail->Body = build_lead_email_html($l);
        $mail->AltBody = build_lead_email_text($l);

        $sent = $mail->send();
        log_notify('[mailer] email sent via ' . (SMTP_PASS !== '' ? 'SMTP ' . SMTP_HOST . ':' . SMTP_PORT : 'local MTA') . ' to ' . MAIL_NOTIFY_TO . ' (lead #' . ($l['lead_id'] ?? '?') . ')');
        return $sent;
    } catch (Throwable $e) {
        log_notify('[mailer] Lead email failed: ' . $e->getMessage());
        return false;
    }
}
