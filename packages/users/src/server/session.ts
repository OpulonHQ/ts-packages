import { Duration, Effect, Exit } from 'effect'
import { getSessionCookie } from 'better-auth/cookies'
import { loadAccess, loadAccessOfSession } from './access.ts'
import { BetterAuth, usersConfig } from './auth.ts'

export const foreignOrigin = (headers: Headers) =>
  Effect.map(Effect.orDie(usersConfig), (config) => {
    const origin = headers.get('origin')
    return origin !== null && origin !== new URL(config.baseUrl).origin
  })

export const authenticate = Effect.fn('Users.authenticate')(function* (
  headers: Headers,
  method: string,
) {
  if (!headers.get('cookie')) return undefined
  if (!['GET', 'HEAD', 'OPTIONS'].includes(method) && (yield* foreignOrigin(headers)))
    return undefined
  const token = getSessionCookie(headers)?.match(/^[A-Za-z0-9]+/)?.[0]
  const [session, read] = yield* Effect.all(
    [
      (yield* BetterAuth).session(headers),
      token ? Effect.exit(loadAccessOfSession(token)) : Effect.succeed(undefined),
    ],
    { concurrency: 2 },
  )
  if (!session) return undefined
  const early = read && Exit.isSuccess(read) ? read.value : undefined
  const access = early?.user.id === session.userId ? early : yield* loadAccess(session.userId)
  if (!access?.active) return undefined
  const { passwordConfirmWindow } = yield* Effect.orDie(usersConfig)
  const confirmedAt = session.passwordConfirmedAt?.getTime()
  return {
    user: access.user,
    sessionId: session.id,
    passwordConfirmed:
      confirmedAt !== undefined &&
      Date.now() - confirmedAt < Duration.toMillis(passwordConfirmWindow),
    setCookies: session.setCookies,
  }
})
