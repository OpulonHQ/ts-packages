# Emails: log, templates, outbox

Emails are written to an outbox row inside the transaction, sent after commit, and listed in the Email log with their outcome; a failed send is retried by the `*/5` sweep with backoff (5 then 10 minutes, at most 3 attempts). Admins customise each template's subject and body per language.

## Sub-features

- `after-commit` an action that emails (invite, reset) yields a log row `Sent` after 1 attempt.
- `sweep` a queued row is sent by the scheduled handler.
- `log` Email log: table `Email log`, columns Queued, Template, Recipients, Subject, Attachments, Status, Attempts; statuses Queued, Sent, Failed, Skipped. The Recipients cell also lists `Cc`, `Bcc` and `Reply to`; Attachments lists each file as `name (size)`.
- `attachments` `POST /api/demo/notes/share` (`{ to, cc?, bcc?, replyTo?, note }`, permission `demo.notes.view`) emails the note with `note.txt` stored with the queued email and `private.txt` fetched by the fixture's `AttachmentResolver` at send time. Reply-to falls back to the fixture's `help@example.test`. With `storedBytes` and/or `fetchedBytes` the email instead carries `stored.bin` and `fetched.bin` of those sizes; more than 4 MiB stored or 10 MiB in total answers 413 `AttachmentsTooLarge` (`scope` `stored` or `total`).
- `smtp` `NODE_EXTRA_CA_CERTS=<cert.pem> VERIFY_SMTP_URL=smtp://user:pass@127.0.0.1:54325 wtdev` (from `fixtures/host`) sends through `smtpMailer()` to a real SMTP server. TLS is required and workerd cannot skip certificate checks, so give Mailpit a self-signed certificate for `IP:127.0.0.1` and trust it through `NODE_EXTRA_CA_CERTS`: `docker run -d --rm -v <dir>:/tls:ro -p 127.0.0.1:54325:1025 -p 127.0.0.1:54326:8025 axllent/mailpit --smtp-auth-accept-any --smtp-tls-cert /tls/cert.pem --smtp-tls-key /tls/key.pem --smtp-require-starttls` (`--smtp-require-tls` and an `smtps://` URL for TLS from the start). Read what arrived from `http://127.0.0.1:54326/api/v1/messages`. `smoke.sh` reads the invitation's log row once, right after the invite, and can see it still `queued` on this path; the row turns `sent` with the Message-ID a moment later.
- `resend-stub` `VERIFY_RESEND_STUB=1 wtdev` (from `fixtures/host`) sends through `Mailer.resend` into a stand-in for Resend inside the Worker: each request logs `resend stub <status> {to, attachments: [{filename, base64Length}]}`, and an email to a `fail-once...` address gets 503 on its first attempt, so the sweep has to retry it.
- `templates` `users.invitation` and `users.password_reset`; Save -> `The template was saved.`, badge `Customized`.

## How to get to it (user POV)

- Sidebar `Email log` -> `/admin/emails/log`.
- Sidebar `Email templates` -> `/admin/emails/templates` -> a template -> `/admin/emails/templates/<key>`.

## Driving it with ui.sh

Preconditions: a Super admin session (smoke owner).

- **Template -> invite -> log.** `$V/ui.sh .claude/skills/verify-host/journeys/emails.mjs email=<owner> 'password=smoke password <run>'`. Proves: `PUT /api/emails/templates/users.invitation/locales/en` 200 + `The template was saved.`; an invite; the Email log row for the invitee with the customised subject and `Sent`.
- **Attachments, copies, reply-to.** `$V/ui.sh .claude/skills/verify-host/journeys/email-attachments.mjs email=<owner> 'password=smoke password <run>'`. Proves: share 200; the log API row's `cc`, `bcc`, `replyTo` and `attachments` (name and size only); the configured reply-to on a send without one; 413 over the stored and the total limit with no log row; the Email log row showing all of them.
- **After commit + sweep.** `$V/smoke.sh` steps `an invitation email is delivered after commit` and `the cron tick sweeps a queued email` (sweep within ~15 s).
- **API view.** `GET /api/emails/log?page=&perPage=&status=` -> `{ rows: [{ templateKey, recipients, subject, status, attempts, ... }], total }`.

## Gotchas

- Locally nothing fires the cron unless something calls `/__scheduled`; `smoke.sh` does, a plain launch doesn't.
- `Mailer.log` logs addresses, subject and attachment names and sizes only; there are no bodies, links or file contents anywhere to read.
- The emails journey leaves `users.invitation` customised for later runs; cleanup's database drop resets it.
