import { Config, Effect, Layer, Option, Redacted } from 'effect'
import { createTransport } from 'nodemailer'
import { Mailer, MailerError } from './server/mailer.ts'

/**
 * A Mailer over SMTP (Nodemailer), for a host that sends through its own mail server instead
 * of Resend. The server is the `EMAILS_SMTP_URL` secret, `smtps://user:password@host:465`
 * (TLS from the start) or `smtp://user:password@host:587` (STARTTLS, required: a server that
 * does not offer it is refused before sign-in); without it every send fails and stays queued
 * for retries. On Cloudflare Workers it needs the `nodejs_compat` flag,
 * and port 25 is blocked there. SMTP has no idempotency key: a retry after a lost answer can
 * deliver the email twice.
 */
export const smtpMailer = () =>
  Layer.effect(
    Mailer,
    Effect.gen(function* () {
      const url = yield* Config.option(Config.Redacted('EMAILS_SMTP_URL'))
      return Mailer.of({
        send: Effect.fn('Mailer.send')(function* (email) {
          if (Option.isNone(url))
            return yield* new MailerError({ message: 'EMAILS_SMTP_URL is not set' })
          const secret = Redacted.value(url.value)
          return yield* Effect.tryPromise({
            try: async (signal) => {
              const transport = createTransport({
                url: secret,
                requireTLS: true,
                connectionTimeout: 15_000,
                greetingTimeout: 15_000,
                socketTimeout: 25_000,
              })
              signal.addEventListener('abort', () => transport.close())
              try {
                const sent = await transport.sendMail({
                  from: email.from,
                  to: [...email.to],
                  cc: email.cc ? [...email.cc] : undefined,
                  bcc: email.bcc ? [...email.bcc] : undefined,
                  replyTo: email.replyTo,
                  subject: email.subject,
                  html: email.html,
                  text: email.text,
                  attachments: email.attachments?.map((a) => ({
                    filename: a.filename,
                    contentType: a.contentType,
                    content: Buffer.from(a.content),
                  })),
                })
                return { id: sent.messageId }
              } finally {
                transport.close()
              }
            },
            catch: (cause) =>
              new MailerError({
                message: `SMTP send failed: ${String(cause).replaceAll(secret, '[url]')}`,
              }),
          }).pipe(
            Effect.timeoutOrElse({
              duration: '30 seconds',
              orElse: () => Effect.fail(new MailerError({ message: 'SMTP timed out' })),
            }),
          )
        }),
      })
    }),
  )
