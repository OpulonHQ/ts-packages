import { useAdmin, useApiClient, useI18n, useUnsavedChanges } from '@opulonjs/admin'
import { languageName } from '@opulonjs/ui'
import {
  computed,
  inject,
  onBeforeUnmount,
  onScopeDispose,
  ref,
  type Ref,
  type ShallowRef,
  watch,
} from 'vue'
import { type CmsAdminContext, cmsContextKey, type CmsUrlTarget } from './context.ts'
import { refusedLocale } from './refused-locale.ts'
import {
  CmsConflict,
  type CmsDefinitions,
  CmsGroup,
  CmsInvalid,
  type Field,
  type ItemDocument,
  type ItemQuery,
  type Label,
  labelText,
  type MenuDocument,
  type PageDocument,
  type PageLocale,
  type SettingsDocument,
  PageStatus,
  type PageSummary,
  type RedirectInput,
  type RefusedField,
} from '../api.ts'
import { publicPath } from '../public.ts'
import { httpUrl } from '../site/live-preview.ts'

/**
 * Props of a cms field widget: built-in or registered with `cmsAdmin({ widgets })`. A widget
 * edits one value (one locale's, for localized fields) through `v-model`; null clears it.
 */
export interface CmsWidgetProps {
  modelValue: unknown
  field: Field
  /** Form path, e.g. `sections.0.title.en`. */
  name: string
  /** The field's label in the admin locale. */
  label: string
  /**
   * "All languages" while the host has several content locales and the field is not localized:
   * show it next to the label. Unset otherwise. Declare it (or `inheritAttrs: false`), or Vue
   * renders it as an attribute of the widget's root element.
   */
  hint?: string
  /**
   * No edit permission, or a request is pending whose response replaces the draft. Write no value
   * until it is false again; a value written meanwhile is lost.
   */
  disabled?: boolean
}

export type PageSelection =
  { readonly kind: 'page' } | { readonly kind: 'section'; readonly id: string }

export const useCmsContext = () => {
  const context = inject(cmsContextKey)
  if (!context) throw new Error('cms screens must be mounted through cmsAdmin()')
  return context
}

/** The pages API for admin screens, plus what they show around it. */
export const usePages = () => {
  const cms = useApiClient(CmsGroup)
  const admin = useAdmin()
  return {
    list: () => cms((client) => client.listPages({ query: {} })),
    get: (id: string) => cms((client) => client.getPage({ params: { id } })),
    create: (draft: PageDocument) => cms((client) => client.createPage({ payload: draft })),
    save: (id: string, version: number, draft: PageDocument) =>
      cms((client) => client.saveDraft({ params: { id }, query: { version }, payload: draft })),
    remove: (id: string) => cms((client) => client.deletePage({ params: { id } })),
    publish: (id: string, version: number) =>
      cms((client) => client.publishPage({ params: { id }, query: { version } })),
    unpublish: (id: string) => cms((client) => client.unpublishPage({ params: { id } })),
    preview: (id: string, draft: PageDocument, locale: string) =>
      cms((client) =>
        client.previewPageDraft({ params: { id }, query: { locale }, payload: draft }),
      ),
    can: admin.can,
    contentLocales: computed(() => admin.me.value?.contentLocales ?? []),
  }
}

/** The redirects API for the redirects screen. */
export const useRedirects = () => {
  const cms = useApiClient(CmsGroup)
  const admin = useAdmin()
  return {
    list: () => cms((client) => client.listRedirects()),
    create: (input: RedirectInput) => cms((client) => client.createRedirect({ payload: input })),
    update: (id: string, input: RedirectInput) =>
      cms((client) => client.updateRedirect({ params: { id }, payload: input })),
    remove: (id: string) => cms((client) => client.deleteRedirect({ params: { id } })),
    importCsv: (csv: string) => cms((client) => client.importRedirects({ payload: { csv } })),
    can: admin.can,
    contentLocales: computed(() => admin.me.value?.contentLocales ?? []),
  }
}

/** The collections, site settings and menus API for admin screens. */
export const useContent = () => {
  const cms = useApiClient(CmsGroup)
  const admin = useAdmin()
  return {
    listItems: (collection: string, query: ItemQuery) =>
      cms((client) => client.listItems({ params: { collection }, query })),
    getItem: (id: string) => cms((client) => client.getItem({ params: { id } })),
    createItem: (collection: string, draft: ItemDocument) =>
      cms((client) => client.createItem({ params: { collection }, payload: draft })),
    saveItem: (id: string, version: number, draft: ItemDocument) =>
      cms((client) => client.saveItemDraft({ params: { id }, query: { version }, payload: draft })),
    removeItem: (id: string) => cms((client) => client.deleteItem({ params: { id } })),
    publishItem: (id: string, version: number) =>
      cms((client) => client.publishItem({ params: { id }, query: { version } })),
    unpublishItem: (id: string) => cms((client) => client.unpublishItem({ params: { id } })),
    getSettings: () => cms((client) => client.getSettings()),
    saveSettings: (version: number, draft: SettingsDocument) =>
      cms((client) => client.saveSettingsDraft({ query: { version }, payload: draft })),
    publishSettings: (version: number) =>
      cms((client) => client.publishSettings({ query: { version } })),
    unpublishSettings: () => cms((client) => client.unpublishSettings()),
    getMenu: (key: string) => cms((client) => client.getMenu({ params: { key } })),
    saveMenu: (key: string, version: number, draft: MenuDocument) =>
      cms((client) =>
        client.saveMenuDraft({ params: { key }, query: { version }, payload: draft }),
      ),
    publishMenu: (key: string, version: number) =>
      cms((client) => client.publishMenu({ params: { key }, query: { version } })),
    unpublishMenu: (key: string) => cms((client) => client.unpublishMenu({ params: { key } })),
    listPages: (query: { readonly locale?: string } = {}) =>
      cms((client) => client.listPages({ query })),
    getPage: (id: string) => cms((client) => client.getPage({ params: { id } })),
    can: admin.can,
    contentLocales: computed(() => admin.me.value?.contentLocales ?? []),
  }
}

export interface ShareTarget {
  readonly kind: 'page' | 'item'
  readonly id: string
}

export const useShareLink = (target: () => ShareTarget) => {
  const cms = useApiClient(CmsGroup)
  const request = () => ({ params: { id: target().id } })
  const isPage = () => target().kind === 'page'
  return {
    get: () =>
      cms((client) =>
        isPage() ? client.getPageShareLink(request()) : client.getItemShareLink(request()),
      ),
    create: () =>
      cms((client) =>
        isPage() ? client.createPageShareLink(request()) : client.createItemShareLink(request()),
      ),
    revoke: () =>
      cms((client) =>
        isPage() ? client.revokePageShareLink(request()) : client.revokeItemShareLink(request()),
      ),
  }
}

const usable = (el: HTMLElement) =>
  !el.matches(':disabled, [tabindex="-1"], [aria-hidden="true"], [hidden] *') &&
  el.checkVisibility?.() !== false
export const firstControl = (root: Element) =>
  [...root.querySelectorAll<HTMLElement>('input, textarea, select, [contenteditable="true"]')].find(
    usable,
  ) ?? [...root.querySelectorAll<HTMLElement>('button:not([role="tab"])')].find(usable)

export const shownLocale = (locales: ReadonlyArray<string>, locale: string | undefined) =>
  locale !== undefined && locales.includes(locale) ? locale : (locales[0] ?? '')

type Locales = { readonly locales: Readonly<Record<string, PageLocale>> }

export const publishedOrDraft = <D extends Locales>(
  { draft, published }: { readonly draft: D; readonly published: D | null },
  locale: string,
): D => (published?.locales[locale]?.available ? published : draft)

export const documentPath = (
  locales: ReadonlyArray<string>,
  document: { readonly draft: Locales; readonly published: Locales | null },
  locale: string,
) => {
  const path = publishedOrDraft(document, locale).locales[locale]?.path.trim()
  return path ? publicPath(locales, locale, path) : undefined
}

export const viewLinks = (
  { live, preview }: Pick<CmsAdminContext, 'live' | 'preview'>,
  document: { readonly id: string; readonly draft: Locales; readonly published: Locales | null },
  locale: string,
  collection?: string,
) => {
  const href = (url: ((target: CmsUrlTarget) => string) | undefined, path: string | undefined) =>
    url && path !== undefined
      ? httpUrl(
          url({
            id: document.id,
            path,
            locale,
            ...(collection === undefined ? {} : { collection }),
          }),
          location.href,
        )?.href
      : undefined
  const published = document.published?.locales[locale]
  return {
    liveUrl: href(live?.url, published?.available ? published.path : undefined),
    draftUrl: href(preview?.url, document.draft.locales[locale]?.path ?? ''),
  }
}

export const useLocaleHints = (locales: () => ReadonlyArray<string>) => {
  const { t, locale } = useI18n()
  return {
    language: (code: string) =>
      locales().length > 1 ? languageName(code, locale.value) : undefined,
    shared: () => (locales().length > 1 ? t('cms.fields.allLanguages') : undefined),
  }
}

export const languageFilter = ':language'

/** The Languages column and Language filter of the pages and collection lists, while the host
 *  has several content locales. */
export const useLanguageColumn = (locales: () => ReadonlyArray<string>) => {
  const { t, locale } = useI18n()
  const several = () => locales().length > 1
  return {
    columns: computed(() =>
      several() ? [{ key: 'locales', label: t('cms.columns.languages') }] : [],
    ),
    filters: computed(() =>
      several()
        ? [
            {
              key: languageFilter,
              label: t('cms.columns.language'),
              options: locales().map((code) => ({
                label: languageName(code, locale.value),
                value: code,
              })),
            },
          ]
        : [],
    ),
  }
}

export const statusFilter = ':status'
export const noindexFilter = ':noindex'

export const useStateFilters = (havePages: () => boolean) => {
  const { t } = useI18n()
  return computed(() => [
    {
      key: statusFilter,
      label: t('cms.columns.status'),
      options: PageStatus.literals.map((value) => ({ label: t(`cms.status.${value}`), value })),
    },
    ...(havePages()
      ? [
          {
            key: noindexFilter,
            label: t('cms.columns.searchEngines'),
            options: [
              { label: t('cms.searchEngines.hidden'), value: 'true' },
              { label: t('cms.searchEngines.notHidden'), value: 'false' },
            ],
          },
        ]
      : []),
  ])
}

export const useContentLocale = (
  locales: () => ReadonlyArray<string>,
  status: Ref<ActionResult | undefined>,
) => {
  const chosen = useCmsContext().contentLocale
  watch(status, (result) => {
    if (result?.kind !== 'error') return
    const refused = result.contentLocale ?? refusedLocale(result.message, locales())
    if (refused !== undefined) chosen.value = refused
  })
  return computed({
    get: () => shownLocale(locales(), chosen.value),
    set: (locale: string) => (chosen.value = locale),
  })
}

export interface ActionResult {
  kind: 'ok' | 'error' | 'conflict'
  message: string
  contentLocale?: string
}

export const useDraftChanges = <D>(options: {
  readonly draft: Ref<D | undefined>
  readonly baseline: ShallowRef<D | undefined>
  readonly save: () => unknown
  readonly busy: () => boolean
}) => {
  const { t } = useI18n()
  return useUnsavedChanges({
    current: () => options.draft.value,
    saved: () => options.baseline.value,
    save: options.save,
    discard: () => {
      if (options.baseline.value !== undefined)
        options.draft.value = structuredClone(options.baseline.value)
    },
    busy: options.busy,
    saveLabel: () => t('cms.page.save'),
  })
}

/**
 * Disabling the form while `locked` blurs the focused control to `<body>`. Once the lock has ended
 * and the response has rendered, focus goes back to that control, or to the form itself (a
 * `tabindex="-1"` target) when the control is gone, hidden, or sat in a dialog. Focus that went
 * anywhere but `<body>` meanwhile stays put.
 */
export const useFocusReturn = (locked: () => boolean, form: () => HTMLElement | null) => {
  let held: HTMLElement | 'form' | undefined
  let timer: ReturnType<typeof setTimeout> | undefined
  const lost = () => !document.activeElement || document.activeElement === document.body
  onScopeDispose(() => clearTimeout(timer))
  watch(
    locked,
    (now) => {
      if (now) {
        const active = document.activeElement
        if (active instanceof HTMLElement && active !== document.body)
          held = active.closest('[role="dialog"]') ? 'form' : active
        return
      }
      clearTimeout(timer)
      timer = setTimeout(() => {
        if (locked() || !held) return
        const target = held
        held = undefined
        if (!lost()) return
        if (
          target !== 'form' &&
          target.isConnected &&
          target.checkVisibility?.() !== false &&
          !target.closest('[aria-hidden="true"]')
        )
          target.focus()
        if (lost()) form()?.focus()
      })
    },
    { flush: 'sync' },
  )
}

/**
 * Runs one editor action at a time: pending flag, then a success or failure message to show.
 * `apply` takes the response before `pending` ends, so widgets locked meanwhile unlock onto it.
 * An action of several requests checks `current()` between them: false once navigated away.
 */
export const useAction = (failed: () => string) => {
  const { failureStatus } = useFailures()
  const pending = ref(false)
  const status = ref<ActionResult>()
  let ticket = 0
  const invalidate = () => {
    ticket++
    pending.value = false
    status.value = undefined
  }
  onBeforeUnmount(invalidate)
  const run = async <T>(
    action: (current: () => boolean) => Promise<T | void>,
    done: string,
    apply: (result: T) => void = () => {},
  ) => {
    if (pending.value) return
    const request = ++ticket
    const current = () => request === ticket
    pending.value = true
    status.value = undefined
    try {
      const result = await action(current)
      if (!current()) return
      if (result !== undefined) apply(result)
      status.value = { kind: 'ok', message: done }
    } catch (error) {
      if (current()) status.value = failureStatus(error, failed())
    } finally {
      if (current()) pending.value = false
    }
  }
  return { pending, status, run, invalidate }
}

/** System pages go by their label in the admin locale, other pages by the server's title. */
export const pageTitle = (
  definitions: CmsDefinitions,
  page: Pick<PageSummary, 'systemKey' | 'title'>,
  locale: string,
) => {
  const system = page.systemKey === null ? undefined : definitions.systemPages[page.systemKey]
  return system ? labelText(system.label, locale) : page.title
}

export const sectionLabel = (definitions: CmsDefinitions, type: string, locale: string) =>
  labelText(definitions.sections[type]?.label, locale)

export const useFailures = () => {
  const { t, locale } = useI18n()
  const { me } = useAdmin()
  const hints = useLocaleHints(() => me.value?.contentLocales ?? [])
  const refusal = ({ label, rule, locale: code, list, section }: RefusedField) => {
    const text = (own: Label) => labelText(own, locale.value)
    const language = code === undefined ? undefined : hints.language(code)
    const place = [
      ...(section ? [`${section.number}. ${text(section.label)}`] : []),
      ...(list ? [text(list.label), t('cms.list.item', { n: list.item })] : []),
      language ? `${text(label)} (${language})` : text(label),
    ].join(' › ')
    return `${place}: ${rule === undefined ? t('cms.errors.taken') : text(rule)}`
  }
  const refused = (error: unknown) =>
    error instanceof CmsInvalid || error instanceof CmsConflict ? error : undefined
  const failureMessage = (error: unknown, fallback: string) => {
    const known = refused(error)
    return known?.field ? refusal(known.field) : (known?.message ?? fallback)
  }
  const failureStatus = (error: unknown, fallback: string): ActionResult => {
    const code = refused(error)?.field?.locale
    return {
      kind: error instanceof CmsConflict && error.reason === 'draft_changed' ? 'conflict' : 'error',
      message: failureMessage(error, fallback),
      ...(code === undefined ? {} : { contentLocale: code }),
    }
  }
  return { failureMessage, failureStatus }
}
