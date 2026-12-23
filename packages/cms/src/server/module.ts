import { cachePurgeStatusAccess, defineModule } from '@opulonjs/core'
import { Effect, Layer } from 'effect'
import * as HttpEffect from 'effect/http/HttpEffect'
import type * as HttpServerRequest from 'effect/http/HttpServerRequest'
import * as HttpServerResponse from 'effect/http/HttpServerResponse'
import type * as HttpApi from 'effect/http-api/HttpApi'
import * as HttpApiBuilder from 'effect/http-api/HttpApiBuilder'
import { cacheTagHeader } from '../public.ts'
import {
  cmsAuditActions,
  type CmsDefinitions,
  CmsGroup,
  cmsPermissions,
  CmsReadGroup,
  readCacheControl,
} from '../api.ts'
import { Items } from './collections.ts'
import createDocument from './migrations/0001_create_document.ts'
import createRedirect from './migrations/0002_create_redirect.ts'
import singletons from './migrations/0003_singletons.ts'
import itemListOrder from './migrations/0004_item_list_order.ts'
import documentVersion from './migrations/0005_document_version.ts'
import unroutedItemsAvailable from './migrations/0006_unrouted_items_available.ts'
import previewLink from './migrations/0007_preview_link.ts'
import { Pages } from './pages.ts'
import { preview, previewTokenLayer } from './preview.ts'
import { makeReader, type Tagged } from './read.ts'
import { Redirects } from './redirects.ts'
import { Menus, Settings } from './site.ts'
import { documentsSource, makeSitemaps } from './sitemap.ts'

export interface CmsOptions {
  /** The host's definitions file (`defineCms`), shared with `cmsAdmin({ definitions })`. */
  readonly definitions: CmsDefinitions
}

/** Read API answers are edge-cached under their Cache-Tags (successful ones only). */
const cached = <A, E, R>(effect: Effect.Effect<Tagged<A>, E, R>) =>
  Effect.gen(function* () {
    const { body, tags } = yield* effect
    const tag = tags === null ? undefined : cacheTagHeader(tags)
    yield* HttpEffect.appendPreResponseHandler((_request, response) =>
      Effect.succeed(
        response.status !== 200
          ? response
          : tag === undefined
            ? // No tags, or too many to purge it by: not edge-cached.
              HttpServerResponse.setHeader(response, 'cache-control', 'private, no-store')
            : HttpServerResponse.setHeaders(response, {
                'cache-control': readCacheControl,
                'cache-tag': tag,
              }),
      ),
    )
    return body
  })

/** The origin public URLs (the sitemaps') are built on: the request's. */
const originOf = (request: HttpServerRequest.HttpServerRequest) =>
  new URL(request.originalUrl, 'http://localhost').origin

/**
 * The cms module (TSPACK-11): pages built from the host's section types, collection items,
 * site settings and menus, with drafts, publishing, revisions and preview under `/api/cms`.
 * Depends on media (media fields hold media ids). Provides `Pages`, `Items`, `Settings`,
 * `Menus` and `Redirects` (with `lookup` for the Read API) to later modules.
 */
export const cms = (options: CmsOptions) =>
  defineModule({
    id: 'cms',
    dependsOn: ['core', 'media'],
    groups: [CmsGroup, CmsReadGroup],
    handlers: (api) =>
      Layer.merge(
        HttpApiBuilder.group(api, 'cms.read', (h) =>
          Effect.gen(function* () {
            const reader = yield* makeReader(options.definitions)
            const sitemaps = yield* makeSitemaps
            return h
              .handle('resolve', ({ query }) => cached(reader.resolve(query.path)))
              .handle('site', ({ query }) => cached(reader.site(query.locale)))
              .handle('collection', ({ params, query }) =>
                cached(reader.collection(params.collection, query)),
              )
              .handle('sitemapIndex', ({ request }) => {
                // The children are served next to the index, under whatever API prefix the
                // host mounted cms at: `<prefix>/cms/sitemaps/<file>`.
                const url = new URL(request.originalUrl, 'http://localhost')
                const children = url.pathname.replace(/sitemap\.xml$/, 'sitemaps/')
                return cached(sitemaps.index(url.origin, children))
              })
              .handle('sitemap', ({ params, request }) =>
                cached(sitemaps.file(originOf(request), params.file)),
              )
          }),
        ),
        handlers(api, options.definitions),
      ),
    layer: previewTokenLayer.pipe(
      Layer.provideMerge(
        Layer.mergeAll(
          Pages.layer(options.definitions),
          Items.layer(options.definitions),
          Settings.layer(options.definitions),
          Menus.layer(options.definitions),
        ),
      ),
      Layer.provideMerge(Redirects.layer),
    ),
    contributes: [
      ...cmsPermissions.filter((p) => p !== 'cms.restricted.view').map(cachePurgeStatusAccess),
      documentsSource('cms.pages', 'page'),
      ...Object.entries(options.definitions.collections)
        .filter(([, c]) => c.routed)

        // Their own namespace: a collection may be named like a cms source (`pages`).
        .map(([key]) => documentsSource(`cms.items.${key}`, 'item', key)),
    ],
    migrations: {
      '0001_create_document': createDocument,
      '0002_create_redirect': createRedirect,
      '0003_singletons': singletons,
      '0004_item_list_order': itemListOrder,
      '0005_document_version': documentVersion,
      '0006_unrouted_items_available': unroutedItemsAvailable(
        Object.keys(options.definitions.collections).filter(
          (key) => !options.definitions.collections[key]!.routed,
        ),
      ),
      '0007_preview_link': previewLink,
    },
    permissions: cmsPermissions,
    auditActions: cmsAuditActions,
  })

/** The editor (admin) endpoints. */
const handlers = (
  api: HttpApi.HttpApi<'opulon', typeof CmsGroup | typeof CmsReadGroup>,
  definitions: CmsDefinitions,
) =>
  HttpApiBuilder.group(api, 'cms', (h) =>
    Effect.gen(function* () {
      const pages = yield* Pages
      const items = yield* Items
      const settings = yield* Settings
      const menus = yield* Menus
      const redirects = yield* Redirects
      const reader = yield* makeReader(definitions)
      return h
        .handle('listPageRevisions', ({ params, query }) =>
          pages.listRevisions(params.id, query.page),
        )
        .handle('getPageRevision', ({ params }) => pages.getRevision(params.id, params.revisionId))
        .handle('restorePageRevision', ({ params, query }) =>
          pages.restoreRevision(params.id, params.revisionId, query.version),
        )
        .handle('listItemRevisions', ({ params, query }) =>
          items.listRevisions(params.id, query.page),
        )
        .handle('getItemRevision', ({ params }) => items.getRevision(params.id, params.revisionId))
        .handle('restoreItemRevision', ({ params, query }) =>
          items.restoreRevision(params.id, params.revisionId, query.version),
        )
        .handle('listSettingsRevisions', ({ query }) => settings.listRevisions(query.page))
        .handle('getSettingsRevision', ({ params }) => settings.getRevision(params.revisionId))
        .handle('restoreSettingsRevision', ({ params, query }) =>
          settings.restoreRevision(params.revisionId, query.version),
        )
        .handle('listMenuRevisions', ({ params, query }) =>
          menus.listRevisions(params.key, query.page),
        )
        .handle('getMenuRevision', ({ params }) => menus.getRevision(params.key, params.revisionId))
        .handle('restoreMenuRevision', ({ params, query }) =>
          menus.restoreRevision(params.key, params.revisionId, query.version),
        )
        .handle('listPages', ({ query }) => pages.list(query.locale))
        .handle('getPage', ({ params }) => pages.get(params.id))
        .handle('createPage', ({ payload }) => pages.create(payload))
        .handle('saveDraft', ({ params, query, payload }) =>
          pages.saveDraft(params.id, query.version, payload),
        )
        .handle('deletePage', ({ params }) => pages.remove(params.id))
        .handle('publishPage', ({ params, query }) => pages.publish(params.id, query.version))
        .handle('unpublishPage', ({ params }) => pages.unpublish(params.id))
        .handle('previewPage', ({ params, query }) =>
          preview(pages.preview(params.id, query.locale)),
        )
        .handle('previewPageDraft', ({ params, query, payload }) =>
          preview(pages.previewDraft(params.id, payload, query.locale)),
        )
        .handle('listItems', ({ params, query }) => items.list(params.collection, query))
        .handle('createItem', ({ params, payload }) => items.create(params.collection, payload))
        .handle('getItem', ({ params }) => items.get(params.id))
        .handle('saveItemDraft', ({ params, query, payload }) =>
          items.saveDraft(params.id, query.version, payload),
        )
        .handle('deleteItem', ({ params }) => items.remove(params.id))
        .handle('publishItem', ({ params, query }) => items.publish(params.id, query.version))
        .handle('unpublishItem', ({ params }) => items.unpublish(params.id))
        .handle('previewItem', ({ params, query }) =>
          preview(items.preview(params.id, query.locale)),
        )
        .handle('getPageShareLink', ({ params }) => pages.shareLink(params.id))
        .handle('createPageShareLink', ({ params }) => pages.createShareLink(params.id))
        .handle('revokePageShareLink', ({ params }) => pages.revokeShareLink(params.id))
        .handle('getItemShareLink', ({ params }) => items.shareLink(params.id))
        .handle('createItemShareLink', ({ params }) => items.createShareLink(params.id))
        .handle('revokeItemShareLink', ({ params }) => items.revokeShareLink(params.id))
        .handle('getSettings', () => settings.get())
        .handle('saveSettingsDraft', ({ query, payload }) =>
          settings.saveDraft(query.version, payload),
        )
        .handle('publishSettings', ({ query }) => settings.publish(query.version))
        .handle('unpublishSettings', () => settings.unpublish())
        .handle('previewSettings', ({ query }) => preview(settings.preview(query.locale)))
        .handle('listMenus', () => menus.list())
        .handle('getMenu', ({ params }) => menus.get(params.key))
        .handle('saveMenuDraft', ({ params, query, payload }) =>
          menus.saveDraft(params.key, query.version, payload),
        )
        .handle('publishMenu', ({ params, query }) => menus.publish(params.key, query.version))
        .handle('unpublishMenu', ({ params }) => menus.unpublish(params.key))
        .handle('previewMenu', ({ params, query }) =>
          preview(menus.preview(params.key, query.locale)),
        )
        .handle('listRedirects', () => redirects.list())
        .handle('createRedirect', ({ payload }) => redirects.create(payload))
        .handle('updateRedirect', ({ params, payload }) => redirects.update(params.id, payload))
        .handle('deleteRedirect', ({ params }) => redirects.remove(params.id))
        .handle('importRedirects', ({ payload }) => redirects.importCsv(payload.csv))
        .handle('restricted', ({ query }) => preview(reader.restricted(query.path)))
    }),
  )
