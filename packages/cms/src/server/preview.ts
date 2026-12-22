import { RateLimit } from '@opulonjs/core'
import { Effect, Layer } from 'effect'
import * as HttpEffect from 'effect/http/HttpEffect'
import * as HttpRouter from 'effect/http/HttpRouter'
import { HttpServerRequest, ParsedSearchParams } from 'effect/http/HttpServerRequest'
import * as HttpServerResponse from 'effect/http/HttpServerResponse'
import { SqlClient } from 'effect/sql/SqlClient'
import { ItemPreview, PagePreview, PreviewRateLimited, PreviewToken } from '../api.ts'
import { Items } from './collections.ts'
import { Pages } from './pages.ts'

const draftHeaders = HttpEffect.appendPreResponseHandler((_request, response) =>
  Effect.succeed(
    HttpServerResponse.setHeaders(response, {
      'cache-control': 'private, no-store',
      'x-robots-tag': 'noindex, nofollow',
    }),
  ),
)
/** Previews read drafts: answered `private, no-store` and noindex. */
export const preview = <A, E, R>(effect: Effect.Effect<A, E, R>) =>
  draftHeaders.pipe(Effect.andThen(effect))

const failuresPerMinute = 30
const pageJson = HttpServerResponse.schemaJson(PagePreview)
const itemJson = HttpServerResponse.schemaJson(ItemPreview)

/**
 * Answers a preview whose `?token=` is its document's share link, without a session. Any other
 * token leaves the request to the endpoint's own policy, and counts against its sender's address.
 */
export const previewTokenLayer = Layer.effect(
  PreviewToken,
  Effect.gen(function* () {
    const pages = yield* Pages
    const items = yield* Items
    const sql = yield* SqlClient
    return PreviewToken.of((httpEffect, { endpoint }) =>
      Effect.gen(function* () {
        const { token, locale } = yield* ParsedSearchParams
        if (typeof token !== 'string') return yield* httpEffect
        const { id = '' } = yield* HttpRouter.params
        const requested = typeof locale === 'string' ? locale : undefined
        const shared =
          endpoint.identifier === 'previewItem'
            ? items.previewShared(id, token, requested).pipe(Effect.flatMap(itemJson))
            : pages.previewShared(id, token, requested).pipe(Effect.flatMap(pageJson))
        return yield* preview(shared).pipe(
          Effect.catchTags({
            HttpBodyError: Effect.die,
            CmsNotFound: () =>
              Effect.gen(function* () {
                const { headers } = yield* HttpServerRequest
                const hit = yield* RateLimit.hit(
                  `cms.share-link:${headers['cf-connecting-ip'] ?? ''}`,
                  failuresPerMinute,
                  '1 minute',
                ).pipe(Effect.provideService(SqlClient, sql))
                if (!hit.allowed)
                  return yield* new PreviewRateLimited({ retryAfter: hit.retryAfter })
                return yield* httpEffect
              }),
          }),
        )
      }),
    )
  }),
)
