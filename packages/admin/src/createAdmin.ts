import 'virtual:opulon-ui.css'
import { Me as MeSchema } from '@opulonjs/core/api'
import { Schema } from 'effect'
import { type Brand, uiPlugin } from '@opulonjs/ui'
import {
  computed,
  createApp,
  defineAsyncComponent,
  isVNode,
  shallowReactive,
  shallowRef,
  type App,
  type FunctionalComponent,
} from 'vue'
import { createI18n } from 'vue-i18n'
import {
  createRouter,
  createWebHistory,
  isNavigationFailure,
  NavigationFailureType,
  type RouteComponent,
  type RouteLocationNormalized,
  type RouteRecordSingleView,
} from 'vue-router'
import { shellMessages } from './messages.ts'
import type { Access, AdminModule, Lazy, Messages } from './module.ts'
import NotFound from './shell/NotFound.vue'
import Shell from './shell/Shell.vue'
import {
  adminStateKey,
  apiContextKey,
  failedScreenKey,
  losesChanges,
  type AdminState,
  type Me,
  type PasswordRequest,
  type NavTarget,
  type ShellEditor,
  type ShellNavGroup,
  type Status,
} from './state.ts'

type RouteLoader = () => Promise<RouteComponent | { readonly default: RouteComponent }>

export interface AdminOptions {
  /** The same brand object the host passes to `opulonAdmin({ brand })` in its Vite config. */
  readonly brand: Brand
  readonly modules: ReadonlyArray<AdminModule>
  /** Host components by route name; the route's path, access and navigation stay intact. */
  readonly overrides?: Readonly<Record<string, RouteComponent | RouteLoader>>
  /** Host messages by admin locale, merged over the shell's. */
  readonly messages?: Readonly<Record<string, Messages>>
  /**
   * The admin locales the host offers, in the order of the language menu. Default: `en`, `sk`
   * and every other locale of `messages`. Texts a locale lacks are shown in English.
   */
  readonly locales?: ReadonlyArray<string>
  /** Host nav groups (`admin.groups.<id>` labels) by order; built-ins are 100, 200, 300. */
  readonly navGroups?: Readonly<Record<string, number>>
  /**
   * For users without an admin locale, or with one the host does not offer. Default `en` when
   * offered, else the first of `locales`.
   */
  readonly defaultLocale?: string
  /** Defaults to what the `opulonAdmin()` Vite preset injected, else `/api`. */
  readonly apiPrefix?: `/${string}`
  /** Defaults to what the `opulonAdmin()` Vite preset injected (the commit SHA). */
  readonly buildId?: string
  /** Defaults to the global fetch; the host can add credentials, tests route it into the Worker. */
  readonly fetch?: typeof globalThis.fetch
}

declare module 'vue-router' {
  interface RouteMeta {
    module?: string
    access?: Access
    /** The route of the nav entry this screen belongs to (`AdminRoute.nav`). */
    nav?: string
  }
}

const builtInGroups: Readonly<Record<string, number>> = { content: 100, users: 200, settings: 300 }

const isRouteComponent = (component: RouteComponent | RouteLoader): component is RouteComponent =>
  typeof component !== 'function' ||
  'displayName' in component ||
  'props' in component ||
  '__vccOpts' in component

const lazy = (component: RouteLoader) => () =>
  Promise.resolve(component()).then((loaded: unknown): RouteComponent => {
    if (typeof loaded === 'function') return loaded as RouteComponent
    if (loaded && typeof loaded === 'object' && !isVNode(loaded) && !Array.isArray(loaded))
      return 'default' in loaded ? (loaded.default as RouteComponent) : (loaded as RouteComponent)
    return component as FunctionalComponent
  })

const injected = (name: string) =>
  document.querySelector<HTMLMetaElement>(`meta[name="${name}"]`)?.content

/**
 * vue-i18n messages from a catalog: `permissions`, `permissionGroups` and `audit` labels become
 * root keys (`permissions.demo.notes.view`, since permission keys contain dots), the rest goes
 * under `namespace` when given.
 */
const toI18n = (catalog: Messages, namespace?: string): Messages => {
  const { permissions, permissionGroups, audit, ...rest } = catalog
  const labels = Object.fromEntries(
    Object.entries({ permissions, permissionGroups, audit }).flatMap(([kind, entries]) =>
      typeof entries === 'object'
        ? Object.entries(entries).map(([key, label]) => [`${kind}.${key}`, label])
        : [],
    ),
  )
  return { ...labels, ...(namespace ? { [namespace]: rest } : rest) }
}

const liveAdmins = new Set<() => void>()

/**
 * The admin SPA, served at `/admin`: Nuxt UI dashboard layout, nav groups and dashboard
 * widgets filtered by the user's permissions, sign-in routing through the one auth provider,
 * the user's admin locale, and a reload notice once the server runs another build. Modules the
 * server does not run (missing from `/me`) are hidden, with a dev warning.
 * Mount the returned app: `createAdmin({...}).mount('#app')`.
 */
export const createAdmin = (options: AdminOptions): App => {
  const routeNames = new Set([
    'dashboard',
    'core.audit',
    'notFound',
    ...options.modules.flatMap((m) => m.routes.map((r) => r.name)),
  ])
  for (const name of Object.keys(options.overrides ?? {})) {
    if (!routeNames.has(name)) throw new Error(`createAdmin: unknown route override "${name}"`)
  }
  const ids = new Set<string>()
  for (const m of options.modules) {
    for (const route of m.routes) {
      if (/^\/audit\/*$/i.test(route.path) && route.name !== 'core.audit')
        throw new Error(`createAdmin: path "${route.path}" is reserved for route "core.audit"`)
    }
    if (ids.has(m.id)) throw new Error(`createAdmin: duplicate admin module id "${m.id}"`)
    ids.add(m.id)
  }
  const providers = options.modules.filter((m) => m.auth)
  if (providers.length !== 1) {
    throw new Error(
      `createAdmin: exactly one auth provider required, found ${providers.length}` +
        (providers.length ? ` (${providers.map((m) => m.id).join(', ')})` : ''),
    )
  }
  const auth = providers[0]!
  const signIn = auth.routes.find((r) => r.name === auth.auth?.signInRoute)
  if (!signIn?.public) {
    throw new Error(
      `createAdmin: sign-in route "${auth.auth?.signInRoute}" must be a public route of "${auth.id}"`,
    )
  }

  const apiPrefix = options.apiPrefix ?? injected('opulon-api-prefix') ?? '/api'
  const buildId = options.buildId ?? injected('opulon-build-id')
  const fetch = options.fetch ?? globalThis.fetch.bind(globalThis)
  const groups = { ...builtInGroups, ...options.navGroups }

  const catalogs: Record<string, Messages> = Object.fromEntries(
    Object.entries(shellMessages).map(([locale, m]) => [locale, toI18n(m)]),
  )
  for (const [locale, m] of Object.entries(options.messages ?? {})) {
    catalogs[locale] = { ...catalogs[locale], ...toI18n(m) }
  }
  const locales = options.locales ?? [
    ...new Set(['en', 'sk', ...Object.keys(options.messages ?? {})]),
  ]
  const defaultLocale =
    options.defaultLocale ?? (locales.includes('en') ? 'en' : (locales[0] ?? 'en'))
  if (!locales.includes(defaultLocale)) {
    throw new Error(
      `createAdmin: default locale "${defaultLocale}" is not one of the offered locales (${locales.join(', ')})`,
    )
  }
  const i18n = createI18n({
    legacy: false,
    locale: defaultLocale,
    fallbackLocale: 'en',
    messages: catalogs,
  })

  const me = shallowRef<Me>()
  const status = shallowRef<Status>('loading')
  const enabled = computed(() => options.modules.filter((m) => me.value?.modules.includes(m.id)))
  const can = (permission: string) => me.value?.permissions.includes(permission) ?? false
  const auditOverride = options.modules.some((m) => m.routes.some((r) => r.name === 'core.audit'))
  const allowed = (access: Access | undefined) =>
    !access || access.public || access.signedIn || can(access.permission)

  let unmounted = false
  let epoch = 0
  const begin = () => {
    const turn = ++epoch
    return () => !unmounted && turn === epoch
  }
  let session = 0
  type Pick = { readonly userId: string; readonly session: number }
  const waitingPicks: Array<Pick> = []
  const waitsForPick = (userId: string) =>
    waitingPicks.some((pick) => pick.userId === userId && pick.session === session)
  // The latest successful write, applied only when the read after it fails for the same user.
  // Write order only stops an older write's late answer from re-arming it.
  let lastWrite:
    | { readonly userId: string; readonly apply: (live: () => boolean) => Promise<void> | void }
    | undefined
  let writeOrder = 0
  let armedWriteOrder = 0
  const passwordRequest = shallowRef<PasswordRequest>()
  let passwordClock = 0
  let confirmedAt = 0
  let cancelledAt = 0
  const cancelPasswordWaits = () => {
    cancelledAt = ++passwordClock
    passwordRequest.value?.cancel()
  }
  const showSignedOut = () => {
    session++
    cancelPasswordWaits()
    lastWrite = undefined
    me.value = undefined
    status.value = 'signedOut'
  }
  const getMe = async (): Promise<Me | 'signedOut'> => {
    const response = await fetch(new URL(`${apiPrefix}/me`, location.origin), {
      credentials: 'same-origin',
    })
    if (response.status === 401) return 'signedOut'
    if (!response.ok) throw new Error(`${apiPrefix}/me answered ${response.status}`)
    return Schema.decodeUnknownSync(MeSchema)(await response.json())
  }

  const loadMessages = (locale: string, modules: ReadonlyArray<AdminModule>, live: () => boolean) =>
    Promise.all(
      modules.map(async (m) => {
        const catalogs: Readonly<Record<string, Lazy<Messages> | undefined>> = m.messages
        const load = catalogs[locale] ?? m.messages.en
        const { default: messages } = await load()
        if (live()) i18n.global.mergeLocaleMessage(locale, toI18n(messages, m.id))
      }),
    )

  /** Loads the modules' catalogs for a user's locale (en as the fallback) and switches to it. */
  const applyLocale = async (
    requested: string | null,
    modules: ReadonlyArray<AdminModule>,
    live: () => boolean,
  ) => {
    const locale = requested && locales.includes(requested) ? requested : defaultLocale
    await Promise.all([
      loadMessages(locale, modules, live),
      locale === 'en' ? undefined : loadMessages('en', modules, live),
    ])
    if (!live()) return
    i18n.global.locale.value = locale
    document.documentElement.lang = locale
  }

  // The auth provider's messages are needed before sign-in, too.
  let reading: Promise<void> | undefined
  const load = () => {
    const live = begin()
    const loading = getMe()
      .then(async (first) => {
        if (first === 'signedOut') {
          await applyLocale(i18n.global.locale.value, [auth], live).catch((error: unknown) =>
            console.error(error),
          )
          if (live()) showSignedOut()
          return
        }
        for (const m of options.modules) {
          if (!first.modules.includes(m.id) && import.meta.env.DEV) {
            console.warn(
              `[@opulonjs/admin] admin module "${m.id}" is hidden: the server does not run it (missing from /me).`,
            )
          }
        }
        const shows = () => live() && !waitsForPick(first.user.id)
        await applyLocale(
          first.locale,
          options.modules.filter((m) => first.modules.includes(m.id)),
          shows,
        )
        if (!live()) return
        if (me.value && waitsForPick(first.user.id)) {
          me.value = { ...first, locale: me.value.locale }
          return
        }
        if (me.value && me.value.user.id !== first.user.id) {
          session++
          cancelPasswordWaits()
        }
        lastWrite = undefined
        me.value = first
        status.value = 'ready'
      })
      .catch((error: unknown) => {
        console.error(error)
        if (!live()) return
        if (status.value !== 'ready') status.value = 'failed'
        else if (lastWrite && lastWrite.userId === me.value?.user.id) {
          const { userId, apply } = lastWrite
          const shows = () => live() && !waitsForPick(userId)
          Promise.resolve(apply(shows)).catch((error: unknown) => console.error(error))
        }
      })
    reading = loading
    const settle = () => {
      if (reading === loading) reading = undefined
    }
    void loading.then(settle, settle)
    return loading
  }
  let ready = load()
  const toSignIn = async () => {
    const route = router.currentRoute.value
    if (unmounted || status.value !== 'signedOut' || route.meta.access?.public) return
    if (route.matched.length > 0) await router.push({ name: auth.auth!.signInRoute })
  }
  const read = async () => {
    ready = load()
    await ready
    await toSignIn()
  }
  // A write's own answer may belong to an ended session or be older than another write, so the
  // shell shows what the server holds after it, read fresh.
  const afterWrite = async (
    write: Promise<void>,
    apply: NonNullable<typeof lastWrite>['apply'],
  ) => {
    const userId = me.value?.user.id
    const sentIn = session
    const order = ++writeOrder
    try {
      await write
      if (userId && sentIn === session && order > armedWriteOrder) {
        armedWriteOrder = order
        lastWrite = { userId, apply }
      }
    } finally {
      await read()
    }
  }

  const nav = computed<ReadonlyArray<ShellNavGroup>>(() => {
    const routes = new Map<string, Access>([
      ['core.audit', { permission: 'core.audit.view' }],
      ...options.modules.flatMap((m) => m.routes.map((r): [string, Access] => [r.name, r])),
    ])
    const items = [
      ...enabled.value.flatMap((m) =>
        (m.nav ?? []).map((n) => ({
          ...n,
          label: `${m.id}.${n.label}`,
          ...(n.children
            ? {
                children: n.children.map((c) => ({
                  label: typeof c.label === 'string' ? `${m.id}.${c.label}` : c.label,
                  params: c.params,
                })),
              }
            : {}),
        })),
      ),
      ...(me.value?.modules.includes('core') && !auditOverride
        ? [
            {
              label: 'admin.audit.title',
              route: 'core.audit',
              group: 'settings',
              order: 100,
              icon: 'i-lucide-history',
            },
          ]
        : []),
    ]
      .filter((n) => allowed(routes.get(n.route)))
      .sort((a, b) => (a.order ?? 0) - (b.order ?? 0))
    const ids = [...new Set(items.map((n) => n.group ?? ''))].sort(
      (a, b) => (a ? (groups[a] ?? 1000) : 0) - (b ? (groups[b] ?? 1000) : 0),
    )
    return ids.map((id) => ({
      ...(id ? { id } : {}),
      items: items
        .filter((n) => (n.group ?? '') === id)
        .map((n) => ({
          label: n.label,
          route: n.route,
          ...(n.icon ? { icon: n.icon } : {}),
          ...('children' in n && n.children?.length ? { children: n.children } : {}),
        })),
    }))
  })

  const allWidgets = options.modules.flatMap((m) =>
    (m.widgets ?? []).map((w) => ({
      module: m.id,
      key: `${m.id}.${w.name}`,
      permission: w.permission,
      order: w.order ?? 0,
      component: defineAsyncComponent(() => w.component().then((m) => m.default)),
    })),
  )
  const widgets = computed(() =>
    allWidgets
      .filter((w) => enabled.value.some((m) => m.id === w.module))
      .filter((w) => w.permission === undefined || can(w.permission))
      .sort((a, b) => a.order - b.order)
      .map(({ key, component }) => ({ key, component })),
  )

  const providerSignOut = auth.auth?.signOut
  const providerSetLocale = auth.auth?.setLocale
  const providerConfirmPassword = auth.auth?.confirmPassword
  let confirming: Promise<boolean> | undefined
  const askPassword = () =>
    (confirming ??= new Promise<boolean>((resolve) => {
      const settle = (confirmed: boolean) => {
        if (passwordRequest.value !== request) return
        passwordRequest.value = undefined
        confirming = undefined
        if (confirmed) confirmedAt = ++passwordClock
        else cancelledAt = ++passwordClock
        resolve(confirmed)
      }
      const request: PasswordRequest = {
        submit: async (password) => {
          const outcome = await providerConfirmPassword!({ apiPrefix, fetch, password }).catch(
            (error: unknown) => {
              console.error(error)
              return 'failed' as const
            },
          )
          if (outcome === 'confirmed') settle(true)
          return outcome
        },
        cancel: () => settle(false),
      }
      passwordRequest.value = request
    }))
  const passwordTicket = () => {
    const sent = ++passwordClock
    const route = router.currentRoute.value.fullPath
    const left = () => sent < cancelledAt || route !== router.currentRoute.value.fullPath
    return {
      answered: async () => {
        if (!left() && sent > confirmedAt) await askPassword()
      },
      maySendAgain: () => !left() && sent < confirmedAt,
    }
  }
  const accountRoute = auth.auth?.accountRoute
  let lastLocaleSave: Promise<void> = Promise.resolve()
  const saveLocale = async (locale: string | null, save: (userId: string) => Promise<void>) => {
    const userId = me.value?.user.id
    if (!userId) return
    const pick: Pick = { userId, session }
    waitingPicks.push(pick)
    const write = lastLocaleSave.then(() => {
      if (unmounted) throw new Error('the admin unmounted before this language was saved')
      if (session !== pick.session)
        throw new Error(
          'another user is shown or a sign-out was seen, so this language was not saved',
        )
      return save(userId).finally(() => {
        if (unmounted) for (const readAgain of liveAdmins) readAgain()
      })
    })
    const picked = () => void waitingPicks.splice(waitingPicks.indexOf(pick), 1)
    lastLocaleSave = write.then(picked, picked)
    await afterWrite(write, async (live) => {
      await applyLocale(locale, enabled.value, live)
      if (me.value && live()) me.value = { ...me.value, locale }
    })
  }
  const editors = shallowReactive<ShellEditor[]>([])
  const registerEditor = (editor: ShellEditor) => {
    editors.push(editor)
    return () => {
      const index = editors.indexOf(editor)
      if (index >= 0) editors.splice(index, 1)
    }
  }
  const unsaved = () => editors.some(losesChanges)
  const discardRequest = shallowRef<(discard: boolean) => void>()
  let asking: Promise<boolean> | undefined
  const confirmDiscard = () =>
    (asking ??= new Promise<boolean>((resolve) => {
      discardRequest.value = (discard) => {
        discardRequest.value = undefined
        asking = undefined
        resolve(discard)
      }
    }))

  const state: AdminState = {
    brand: options.brand,
    me,
    status,
    navTarget: shallowRef<NavTarget>(),
    editors,
    registerEditor,
    confirmDiscard,
    discardRequest,
    passwordRequest,
    stale: computed(
      () => buildId !== undefined && me.value !== undefined && me.value.buildId !== buildId,
    ),
    nav,
    widgets,
    can,
    refresh: read,
    ...(providerSignOut
      ? {
          signOut: () => afterWrite(providerSignOut({ apiPrefix, fetch }), showSignedOut),
        }
      : {}),
    ...(accountRoute ? { accountRoute } : {}),
    locales,
    saveLocale,
    ...(providerSetLocale
      ? {
          setLocale: (locale: string | null) =>
            saveLocale(locale, (userId) => providerSetLocale({ apiPrefix, fetch, userId, locale })),
        }
      : {}),
  }

  const routes: Array<RouteRecordSingleView> = [
    {
      path: '/',
      name: 'dashboard',
      component: lazy(() => import('./shell/Dashboard.vue')),
      meta: { access: { signedIn: true } },
    },
    ...(!auditOverride
      ? [
          {
            path: '/audit',
            name: 'core.audit',
            component: () => import('./audit/AuditScreen.vue'),
            meta: { module: 'core', access: { permission: 'core.audit.view' } },
          },
        ]
      : []),
    ...options.modules.flatMap((m) =>
      m.routes.map((r) => {
        const { name, path, component, nav, ...access } = r
        return {
          path,
          name,
          component: lazy(component),
          meta: { module: m.id, access: access as Access, ...(nav ? { nav } : {}) },
        }
      }),
    ),
    { path: '/:rest(.*)*', name: 'notFound', component: NotFound },
  ]
  const router = createRouter({
    history: createWebHistory('/admin/'),
    routes: routes.map((route) => {
      const component = typeof route.name === 'string' ? options.overrides?.[route.name] : undefined
      return component
        ? { ...route, component: isRouteComponent(component) ? component : lazy(component) }
        : route
    }),
  })
  // Leave guards run before beforeEach, so a host leave guard's error stays in the console.
  let latest: RouteLocationNormalized | undefined
  router.beforeEach((to, from) => {
    if (to.fullPath !== from.fullPath) cancelPasswordWaits()
  })
  router.beforeEach((to, from) =>
    unmounted ||
    status.value !== 'ready' ||
    to.redirectedFrom !== undefined ||
    to.path === from.path ||
    !unsaved()
      ? true
      : confirmDiscard(),
  )
  router.beforeEach(async (to) => {
    latest = to
    await ready
    if (unmounted) return true
    const { module, access } = to.meta
    if (access?.public) return true
    if (status.value === 'signedOut') {
      return { name: auth.auth!.signInRoute, query: { redirect: to.fullPath } }
    }
    if (status.value !== 'ready') return true
    if (module && !me.value?.modules.includes(module)) return { name: 'dashboard' }
    // UX only: the API enforces the permission.
    if (!allowed(access)) return { name: 'dashboard' }
    return true
  })
  router.beforeResolve(() => !unmounted)
  // Re-check the build after each navigation, so an open tab learns about a deploy.
  let latestCheck = 0
  const checkForNewDeploy = () => {
    if (!me.value || unmounted) return
    const turn = epoch
    const check = ++latestCheck
    getMe().then(
      (next) => {
        if (unmounted || turn !== epoch || check !== latestCheck) return
        if (next === 'signedOut') {
          epoch++
          showSignedOut()
          return toSignIn().catch((error: unknown) => console.warn(error))
        }
        if (reading || next.user.id !== me.value?.user.id || next.locale !== me.value.locale) {
          return void read().catch((error: unknown) => console.warn(error))
        }
        lastWrite = undefined
        me.value = { ...next, modules: me.value.modules }
      },
      // A failed re-check keeps the last known state; the next navigation retries.
      (error: unknown) => console.warn(error),
    )
  }
  const failedScreen = shallowRef<string>()
  router.onError((error: unknown, to) => {
    console.error(error)
    if (unmounted || to !== latest) return
    failedScreen.value = to.fullPath
    checkForNewDeploy()
  })
  router.afterEach((to, from, failure) => {
    if (unmounted) return
    if (isNavigationFailure(failure, NavigationFailureType.duplicated)) latest = to
    if (to === latest) failedScreen.value = undefined
    if (from.matched.length > 0) checkForNewDeploy()
  })

  document.title = options.brand.name
  const app = createApp(Shell)
    .use(router)
    .use(i18n)
    .use(uiPlugin)
    .provide(apiContextKey, {
      apiPrefix,
      fetch,
      ...(providerConfirmPassword ? { passwordTicket } : {}),
    })
    .provide(adminStateKey, state)
    .provide(failedScreenKey, failedScreen)
  for (const m of options.modules) m.install?.(app)
  const readAgain = () =>
    void ready
      .then(() => (me.value ? read() : undefined))
      .catch((error: unknown) => console.warn(error))
  liveAdmins.add(readAgain)
  app.onUnmount(() => {
    unmounted = true
    liveAdmins.delete(readAgain)
    cancelPasswordWaits()
    router.options.history.destroy()
  })
  return app
}
