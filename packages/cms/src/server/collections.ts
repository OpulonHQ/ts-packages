import { ContentLocales } from '@opulonjs/core'
import { MediaLibrary } from '@opulonjs/media/server'
import { Context, Effect, Layer } from 'effect'
import { SqlClient } from 'effect/sql/SqlClient'
import type { Forbidden } from 'effect/http-api/HttpApiError'
import {
  type CmsConflict,
  type CmsDefinitions,
  type ItemRevision,
  type RevisionList,
  CmsInvalid,
  CmsNotFound,
  type Collection,
  type Item,
  ItemDocument,
  type ItemPreview,
  type ItemSummary,
  type ItemPage,
  type ItemQuery,
  labelText,
  type ShareLink,
  type ShareLinkInfo,
  titleFieldOf,
} from '../api.ts'
import {
  availableLocales,
  emptyLocale,
  listLocale,
  localizeValue,
  mapFields,
  publicData,
} from '../localize.ts'
import { publicPath } from '../public.ts'
import { checkFields, cleanData, cleanLocales, invalidIn, requiredLocales } from './document.ts'
import { type DocumentRow, documentState, makeDocuments } from './documents.ts'
import { listItems } from './item-query.ts'
import { imageIds, resolveImages } from './rich-text-images.ts'
import { checkUnique } from './unique.ts'

/** Cache-Tags of one item's public responses and of its collection's lists. */
export const itemTags = (id: string, collection: string) => [
  `cms:item:${id}`,
  `cms:collection:${collection}`,
]

type Failure = Forbidden | CmsNotFound

/** Collection items: drafts, publishing and preview. Every method checks permissions itself. */
export class Items extends Context.Service<
  Items,
  {
    readonly list: (
      collection: string,
      query: ItemQuery,
    ) => Effect.Effect<ItemPage, Failure | CmsInvalid>
    readonly listRevisions: (id: string, page?: number) => Effect.Effect<RevisionList, Failure>
    readonly getRevision: (id: string, revisionId: string) => Effect.Effect<ItemRevision, Failure>
    readonly restoreRevision: (
      id: string,
      revisionId: string,
      version: number,
    ) => Effect.Effect<Item, Failure | CmsInvalid | CmsConflict>
    readonly get: (id: string) => Effect.Effect<Item, Failure>
    readonly create: (
      collection: string,
      draft: ItemDocument,
    ) => Effect.Effect<Item, Failure | CmsInvalid | CmsConflict>
    readonly saveDraft: (
      id: string,
      version: number,
      draft: ItemDocument,
    ) => Effect.Effect<Item, Failure | CmsInvalid | CmsConflict>
    readonly remove: (id: string) => Effect.Effect<void, Failure>
    readonly publish: (
      id: string,
      version: number,
    ) => Effect.Effect<Item, Failure | CmsInvalid | CmsConflict>
    readonly unpublish: (id: string) => Effect.Effect<Item, Failure>
    readonly preview: (id: string, locale?: string) => Effect.Effect<ItemPreview, Failure>
    /** `preview` for the holder of the item's share link, whoever asks. */
    readonly previewShared: (
      id: string,
      token: string,
      locale?: string,
    ) => Effect.Effect<ItemPreview, CmsNotFound>
    readonly shareLink: (id: string) => Effect.Effect<ShareLinkInfo | null, Failure>
    /** A new share link of the item's draft; the one before it stops working. */
    readonly createShareLink: (id: string) => Effect.Effect<ShareLink, Failure>
    readonly revokeShareLink: (id: string) => Effect.Effect<void, Failure>
  }
>()('@opulonjs/cms/Items') {
  static readonly layer = (definitions: CmsDefinitions) =>
    Layer.effect(
      Items,
      Effect.gen(function* () {
        const locales = yield* ContentLocales
        const sql = yield* SqlClient
        const media = yield* MediaLibrary
        const defaultLocale = locales[0]!
        const collectionOf = (key: string | null): Collection | undefined =>
          key !== null && Object.hasOwn(definitions.collections, key)
            ? definitions.collections[key]
            : undefined
        const known = (key: string | null) =>
          Effect.fromNullishOr(collectionOf(key)).pipe(
            Effect.mapError(() => new CmsNotFound({ id: key ?? '' })),
          )

        const toSummary = (row: DocumentRow<ItemDocument>): ItemSummary => {
          const collection = collectionOf(row.key)
          const available = availableLocales(
            locales,
            row.draft.locales,
            collection?.routed ?? false,
          )
          const shown = listLocale(locales, available)
          const name = (collection && titleFieldOf(collection)) ?? ''
          const field = collection?.fields[name]
          const value = field && localizeValue(field, row.draft.data[name], shown, shown)
          const own = row.draft.locales[shown]
          return {
            id: row.id,
            collection: row.key ?? '',
            title:
              (typeof value === 'string' && value) || own?.seo.title || own?.path || 'Untitled',
            path: own?.path ? publicPath(locales, shown, own.path) : '',
            locales: available,
            ...documentState(row),
          }
        }
        const toItem = (row: DocumentRow<ItemDocument>): Item => ({
          ...toSummary(row),
          draft: row.draft,
          published: row.published,
          publishedRevisionId: row.publishedRevisionId,
        })
        const inCollection = <A, E>(
          key: string | null,
          f: (collection: Collection) => Effect.Effect<A, E>,
        ) =>
          Effect.gen(function* () {
            const collection = collectionOf(key)

            // A collection removed from the definitions leaves items nothing validates.
            if (!collection)
              return yield* new CmsInvalid({ message: `Unknown collection "${key}".` })
            return yield* f(collection).pipe(
              Effect.mapError((error) =>
                error instanceof CmsInvalid
                  ? invalidIn(labelText(collection.label, 'en'), error)
                  : error,
              ),
            )
          })

        const documents = (yield* makeDocuments)<ItemDocument>({
          kind: 'item',
          schema: ItemDocument,
          permissions: {
            view: 'cms.collections.view',
            edit: 'cms.collections.edit',
            publish: 'cms.collections.publish',
          },
          actions: {
            restored: 'cms.item.restored',
            published: 'cms.item.published',
            unpublished: 'cms.item.unpublished',
            deleted: 'cms.item.deleted',
            shareLinkCreated: 'cms.item.shareLinkCreated',
            shareLinkRevoked: 'cms.item.shareLinkRevoked',
          },
          subject: (row) => ({ type: 'item', id: row.id, label: toSummary(row).title }),
          tags: (row) => itemTags(row.id, row.key ?? ''),
          normalize: (key, document) =>
            inCollection(key, (collection) =>
              Effect.gen(function* () {
                const itemLocales = yield* cleanLocales(
                  locales,
                  document.locales,
                  collection.routed ?? false,
                )
                const data = yield* cleanData(definitions, collection, document.data, locales)
                return {
                  locales: itemLocales,
                  data,
                }
              }),
            ),
          checkRequired: (key, document) =>
            inCollection(key, (collection) =>
              checkFields(
                collection,
                defaultLocale,
                requiredLocales(locales, document.locales, collection.routed ?? false),
                document.data,
              ),
            ),
          checkUnique: (id, key, document) => {
            const collection = collectionOf(key)
            return key !== null && collection
              ? checkUnique(id, key, collection, document.data).pipe(
                  Effect.provideService(SqlClient, sql),
                )
              : Effect.void
          },
          routes: (document) => document.locales,
          shareable: (row) => collectionOf(row.key)?.routed === true,
        })

        const render = (row: DocumentRow<ItemDocument>, requested: string | undefined) =>
          Effect.gen(function* () {
            const locale = requested && locales.includes(requested) ? requested : defaultLocale
            const own = row.draft.locales[locale] ?? emptyLocale()
            const group = collectionOf(row.key) ?? { fields: {} }
            const data = publicData(group, row.draft.data, locale, defaultLocale)
            const ids: Array<string> = []
            mapFields(group, data, (field, value) => ids.push(...imageIds(field, value)))
            const images = yield* media
              .resolve(ids, locale)
              .pipe(Effect.provideService(ContentLocales, locales))
            return {
              id: row.id,
              collection: row.key ?? '',
              locale,
              path: own.path,
              seo: own.seo,
              data: mapFields(group, data, (field, value) =>
                resolveImages(field, value, (image) => images.get(image)),
              ),
            }
          })

        return {
          listRevisions: (id, page) => documents.listRevisions(id, page),
          getRevision: (id, revisionId) => documents.getRevision(id, revisionId),
          restoreRevision: (id, revisionId, version) =>
            documents.restoreRevision(id, revisionId, version).pipe(Effect.map(toItem)),
          list: (collection, query) =>
            known(collection).pipe(
              Effect.flatMap((definition) => listItems({ collection, definition, locales, query })),
              Effect.provideService(SqlClient, sql),
            ),
          get: (id) => documents.get(id).pipe(Effect.map(toItem)),
          create: (collection, draft) =>
            known(collection).pipe(
              Effect.andThen(documents.create(collection, draft)),
              Effect.map(toItem),
            ),
          saveDraft: (id, version, draft) =>
            documents.saveDraft(id, version, draft).pipe(Effect.map(toItem)),

          // Only system pages refuse deletion.
          remove: (id) => documents.remove(id).pipe(Effect.catchTag('CmsConflict', Effect.die)),
          publish: (id, version) => documents.publish(id, version).pipe(Effect.map(toItem)),
          unpublish: (id) => documents.unpublish(id).pipe(Effect.map(toItem)),
          preview: (id, requested) =>
            documents.get(id).pipe(Effect.flatMap((row) => render(row, requested))),
          previewShared: (id, token, requested) =>
            documents
              .getByShareToken(id, token)
              .pipe(Effect.flatMap((row) => render(row, requested))),
          shareLink: (id) => documents.shareLink(id),
          createShareLink: (id) => documents.createShareLink(id),
          revokeShareLink: (id) => documents.revokeShareLink(id),
        }
      }),
    )
}
