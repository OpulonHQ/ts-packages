import type { AddressInfo } from 'node:net'
import { ConfigProvider, Effect, Layer } from 'effect'
import { SMTPServer } from 'smtp-server'
import { expect, onTestFinished, test } from 'vitest'
import { Mailer, type OutgoingEmail } from '../src/server/index.ts'
import { smtpMailer } from '../src/smtp.ts'

const email: OutgoingEmail = {
  from: 'Shop <noreply@example.test>',
  to: ['jana@example.test'],
  replyTo: 'help@example.test',
  subject: 'Hi',
  html: '<p>Hi there</p>',
  text: 'Hi there',
}

interface Received {
  readonly from: string
  readonly to: ReadonlyArray<string>
  readonly user: string | undefined
  readonly raw: string
}

const listen = async ({ password = 'secret', startTls = true } = {}) => {
  const received: Array<Received> = []
  const server = new SMTPServer({
    disabledCommands: startTls ? [] : ['STARTTLS'],
    allowInsecureAuth: true,
    onAuth: (auth, _session, done) =>
      auth.password === password
        ? done(null, { user: auth.username })
        : done(new Error('Invalid login')),
    onData: (stream, session, done) => {
      const chunks: Array<Buffer> = []
      stream.on('data', (chunk: Buffer) => chunks.push(chunk))
      stream.on('end', () => {
        received.push({
          from: session.envelope.mailFrom ? session.envelope.mailFrom.address : '',
          to: session.envelope.rcptTo.map((r) => r.address),
          user: typeof session.user === 'string' ? session.user : undefined,
          raw: Buffer.concat(chunks).toString(),
        })
        done()
      })
    },
  })
  server.on('error', () => undefined)
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))
  onTestFinished(() => new Promise<void>((resolve) => server.close(() => resolve())))
  const { port } = server.server.address() as AddressInfo
  return { received, port }
}

const selfSigned = '?tls.rejectUnauthorized=false'

const send = (env: Record<string, string>, message: OutgoingEmail = email) =>
  Effect.runPromiseExit(
    Effect.flatMap(Mailer, (m) => m.send(message)).pipe(
      Effect.provide(
        smtpMailer().pipe(Layer.provide(ConfigProvider.layer(ConfigProvider.fromEnvRecord(env)))),
      ),
    ),
  )

test('delivers the email to the SMTP server of EMAILS_SMTP_URL, signed in with its credentials', async () => {
  const { received, port } = await listen()
  const exit = await send({
    EMAILS_SMTP_URL: `smtp://mailbox:secret@127.0.0.1:${port}${selfSigned}`,
  })

  expect(exit._tag).toBe('Success')
  expect(received).toHaveLength(1)
  const [message] = received
  expect(message?.user).toBe('mailbox')
  expect(message?.from).toBe('noreply@example.test')
  expect(message?.to).toEqual(['jana@example.test'])
  expect(message?.raw).toContain('From: Shop <noreply@example.test>')
  expect(message?.raw).toContain('Reply-To: help@example.test')
  expect(message?.raw).toContain('Subject: Hi')
  expect(message?.raw).toContain('Content-Type: text/plain')
  expect(message?.raw).toContain('<p>Hi there</p>')
  if (exit._tag === 'Success') expect(message?.raw).toContain(`Message-ID: ${exit.value.id}`)
})

test('delivers to copies and hidden copies, and attaches files with their name and type', async () => {
  const { received, port } = await listen()
  const exit = await send(
    { EMAILS_SMTP_URL: `smtp://mailbox:secret@127.0.0.1:${port}${selfSigned}` },
    {
      ...email,
      cc: ['copy@example.test'],
      bcc: ['hidden@example.test'],
      attachments: [
        {
          filename: 'invoice.pdf',
          contentType: 'application/pdf',
          content: new Uint8Array([37, 80, 68, 70, 0, 255]),
        },
      ],
    },
  )

  expect(exit._tag).toBe('Success')
  const [message] = received
  expect(message?.to).toEqual(['jana@example.test', 'copy@example.test', 'hidden@example.test'])
  expect(message?.raw).toContain('Cc: copy@example.test')
  expect(message?.raw).not.toContain('hidden@example.test')
  expect(message?.raw).toContain('Content-Type: application/pdf; name=invoice.pdf')
  expect(message?.raw).toContain('JVBERgD/')
})

test('fails with the server answer when the login is refused, never leaking the password', async () => {
  const { received, port } = await listen({ password: 'other' })
  const exit = await send({
    EMAILS_SMTP_URL: `smtp://mailbox:secret@127.0.0.1:${port}${selfSigned}`,
  })

  expect(JSON.stringify(exit)).toContain('SMTP send failed')
  expect(JSON.stringify(exit)).toContain('Invalid login')
  expect(JSON.stringify(exit)).not.toContain('secret')
  expect(received).toHaveLength(0)
})

test('fails without connecting when the URL is not set', async () => {
  expect(JSON.stringify(await send({}))).toContain('EMAILS_SMTP_URL is not set')
})

test('refuses a server without STARTTLS before signing in, so the password never crosses in clear', async () => {
  const { received, port } = await listen({ startTls: false })
  const exit = await send({
    EMAILS_SMTP_URL: `smtp://mailbox:secret@127.0.0.1:${port}`,
  })

  expect(JSON.stringify(exit)).toContain('SMTP send failed')
  expect(received).toHaveLength(0)
})
