import { Window } from 'happy-dom'
import { register } from 'node:module'

register('./http-module-hooks.ts', import.meta.url)
const [origin, adminEntry, path, shows, collectionsOverride] = process.argv.slice(2)
if (!origin || !adminEntry || !path || !shows)
  throw new Error(
    'usage: dev-screen.ts <origin> <admin entry> <path> <text> [collections override]',
  )

const window = new Window({ url: origin + path })
const globals = globalThis as unknown as Record<string, unknown>
for (const key of Object.getOwnPropertyNames(window)) {
  if (!(key in globals)) globals[key] = window[key as keyof Window]
}
Object.assign(globals, {
  window,
  document: window.document,
  location: window.location,
  Event: window.Event,
  CustomEvent: window.CustomEvent,
})
Object.defineProperty(globalThis, 'navigator', { value: window.navigator })
window.document.body.innerHTML = '<div id="app"></div>'

interface AdminModule {
  readonly id: string
}
const { createAdmin } = (await import(new URL(adminEntry, origin).href)) as {
  createAdmin: (options: object) => { mount: (selector: string) => void }
}
const { adminModules } = (await import(`${origin}modules.ts`)) as {
  adminModules: ReadonlyArray<AdminModule>
}
const { brand } = (await import(`${origin}brand.ts`)) as { brand: object }

const me = {
  buildId: 'pack-check',
  user: { id: 'u', name: 'U', email: 'u@example.com' },
  locale: null,
  permissions: ['cms.collections.view', 'cms.pages.view'],
  modules: adminModules.map((m) => m.id),
  permissionCatalog: [],
  contentLocales: ['en'],
}
const row = {
  id: 'i1',
  collection: 'posts',
  title: 'Decoded pack-check item',
  path: '/decoded',
  locales: ['en'],
  status: 'draft',
  updatedAt: '2026-01-01T00:00:00.000Z',
  publishedAt: null,
  version: 1,
}
const page = {
  id: 'p1',
  systemKey: null,
  title: 'Decoded pack-check page',
  path: '/decoded',
  locales: ['en'],
  noindex: false,
  restricted: false,
  status: 'draft',
  updatedAt: '2026-01-01T00:00:00.000Z',
  publishedAt: null,
  version: 1,
  draft: {
    locales: {
      en: {
        path: '/decoded',
        available: true,
        seo: { title: '', description: '', image: null, noindex: false },
      },
    },
    sections: [],
  },
  published: null,
  publishedRevisionId: null,
}
const responses: Record<string, unknown> = {
  '/api/me': me,
  '/api/cms/collections/posts/items': { rows: [row], total: 1 },
  '/api/cms/pages/p1': page,
}
const fetch = async (url: string | URL) => {
  const body = responses[new URL(url, origin).pathname]
  return body ? Response.json(body) : new Response(null, { status: 404 })
}
createAdmin({
  brand,
  modules: adminModules,
  apiPrefix: '/api',
  buildId: 'pack-check',
  fetch,
  ...(collectionsOverride
    ? {
        overrides: {
          'cms.collections': () => import(new URL(collectionsOverride, origin).href),
        },
      }
    : {}),
}).mount('#app')

const text = () => window.document.body.textContent
const settled = () => text().includes(shows) || text().includes('The data could not be loaded.')
for (let i = 0; i < 100 && !settled(); i++) await new Promise((r) => setTimeout(r, 100))
if (!text().includes(shows)) {
  console.error(text())
  process.exit(1)
}
process.exit(0)
