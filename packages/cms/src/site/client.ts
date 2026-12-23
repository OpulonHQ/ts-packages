// A plain typed wrapper of the Read API (TSPACK-19 decision 1). Type-only imports from the api
// module: the public site bundle must not load Effect or HttpApiClient.
import type {
  ItemPreview,
  PagePreview,
  PublicItems,
  PublicSite,
  ResolvedPage,
  ResolveResult,
} from '../api.ts'

/** A Read API answer that was not a success (4xx/5xx). `url` leaves a share link's token out. */
export class CmsRequestError extends Error {
  override readonly name = 'CmsRequestError'
  constructor(
    readonly status: number,
    readonly url: string,
  ) {
    super(`cms: ${url} answered ${status}`)
  }
}

export interface CollectionQuery {
  readonly locale?: string
  /** `all` also lists the items other content locales offer, each row with its `alternates`. */
  readonly locales?: 'all'
  /** 1-based (default 1). */
  readonly page?: number
  /** 1 to 100 (default 20). */
  readonly perPage?: number
  /**
   * By publish time (default `newest`), or by a text, number, select or custom field that is not
   * localized: `date:desc`.
   */
  readonly sort?: 'newest' | 'oldest' | `${string}:${'asc' | 'desc'}`
  /** Only items whose reference fields hold this item id. */
  readonly ref?: string
  /** Only these item ids (at most 100). */
  readonly ids?: ReadonlyArray<string>
  /**
   * Only items whose title or rich text holds every word (1 to 10 words, at most 200
   * characters), those with more of the words in the title first.
   */
  readonly search?: string
}

export interface CmsClientOptions {
  /** On Workers SSR the in-process fetch (`@opulonjs/cms/site/nuxt`), else the real one. */
  readonly fetch: typeof fetch
  /** Where the cms group is mounted; default `/api/cms` (absolute outside the browser). */
  readonly baseUrl?: string
}

export type CmsClient = ReturnType<typeof createCmsClient>

export const createCmsClient = ({ fetch, baseUrl = '/api/cms' }: CmsClientOptions) => {
  const request = async (path: string, query: Record<string, string | undefined> = {}) => {
    const address = (parameters: typeof query) => {
      const search = new URLSearchParams(
        Object.entries(parameters).filter((e): e is [string, string] => e[1] !== undefined),
      ).toString()
      return `${baseUrl}${path}${search ? `?${search}` : ''}`
    }
    const response = await fetch(address(query), { headers: { accept: 'application/json' } })
    if (!response.ok)
      throw new CmsRequestError(response.status, address({ ...query, token: undefined }))
    return response
  }
  const get = async <T>(...args: Parameters<typeof request>) =>
    (await (await request(...args)).json()) as T
  const key = encodeURIComponent
  return {
    /** What a public path is: a page, an item, a redirect or not found (always a 200). A page for
     *  signed-in staff only is not found, or its redirect, unless the visitor may open it. */
    resolve: async (path: string): Promise<ResolveResult> => {
      const response = await request('/resolve', { path })
      const answer = (await response.json()) as ResolveResult
      if (answer.kind !== 'not_found' && answer.kind !== 'redirect') return answer
      // Only a restricted address answers these uncached.
      if (/\bpublic\b/.test(response.headers.get('cache-control') ?? '')) return answer
      return get<ResolvedPage>('/restricted', { path }).catch((error: unknown) => {
        if (error instanceof CmsRequestError && [401, 403, 404].includes(error.status))
          return answer
        throw error
      })
    },
    /** Settings, menus and system page paths in a locale (default: the default locale). */
    site: (locale?: string) => get<PublicSite>('/site', { locale }),
    collection: (collection: string, q: CollectionQuery = {}) =>
      get<PublicItems>(`/collections/${key(collection)}`, {
        locale: q.locale,
        locales: q.locales,
        page: q.page?.toString(),
        perPage: q.perPage?.toString(),
        sort: q.sort,
        ref: q.ref,
        ids: q.ids?.join(','),
        search: q.search,
      }),
    /** A page's draft; needs an editor session (cms.pages.view), or the `token` of the page's
     *  share link. Never cached. */
    previewPage: (id: string, locale?: string, token?: string) =>
      get<PagePreview>(`/pages/${key(id)}/preview`, { locale, token }),
    /** An item's draft; needs an editor session (cms.collections.view), or the `token` of the
     *  item's share link. Never cached. */
    previewItem: (id: string, locale?: string, token?: string) =>
      get<ItemPreview>(`/items/${key(id)}/preview`, { locale, token }),
  }
}
