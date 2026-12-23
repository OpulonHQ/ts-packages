import type { Component, InjectionKey, Ref } from 'vue'
import type { CmsDefinitions } from '../api.ts'

/** The page or routed collection item a host URL function builds an address for. */
export interface CmsUrlTarget {
  readonly id: string
  /** The path in `locale`; empty when the locale has none yet. */
  readonly path: string
  readonly locale: string
  /** The collection key of a collection item; unset for a page. */
  readonly collection?: string
}

export interface CmsPreviewOptions {
  /**
   * The host site's page in preview mode, absolute or relative to the admin. The admin posts
   * the live preview only to this URL's origin. The editor's View draft link opens it in a new
   * tab with the saved draft's path.
   */
  readonly url: (page: CmsUrlTarget) => string
}

export interface CmsLiveOptions {
  /**
   * The host site's public page, absolute or relative to the admin. The editor's View live link
   * opens it in a new tab with the published path, while the content locale is published.
   */
  readonly url: (page: CmsUrlTarget) => string
}

export interface CmsAdminContext {
  readonly definitions: CmsDefinitions
  readonly widgets: Readonly<Record<string, Component>>
  readonly preview?: CmsPreviewOptions | undefined
  readonly live?: CmsLiveOptions | undefined
  readonly contentLocale: Ref<string | undefined>
}

export const documentPathKey: InjectionKey<Ref<string | undefined>> = Symbol(
  '@opulonjs/cms/documentPath',
)

export const cmsContextKey: InjectionKey<CmsAdminContext> = Symbol('@opulonjs/cms/admin')
