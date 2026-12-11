---
'@opulonjs/emails': minor
---

Emails can go out over SMTP as well as Resend: `smtpMailer()` from the new `@opulonjs/emails/smtp` entry is a `Mailer` layer over Nodemailer. The server is the `EMAILS_SMTP_URL` secret (`smtps://user:password@host:465` or `smtp://user:password@host:587`). TLS is required: a server that offers no STARTTLS is refused before sign-in. On Cloudflare Workers it needs the `nodejs_compat` flag. Hosts on Resend are unchanged and do not bundle Nodemailer.
