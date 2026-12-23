import { defineCms, fields, type Item, type Page } from '@opulonjs/cms/api'
import { cmsAdmin } from '@opulonjs/cms/admin'
import { expect, test } from 'vitest'
import { adminModules } from '../../admin/modules.ts'
import { definitions as hostDefinitions } from '../../cms/definitions.ts'
import { useAdminLifetime } from '../admin-lifetime.ts'
import { locale, moreAction, moreActions, page, saveDraft, section, useCmsHost } from './helpers.ts'

// Runs in the `admin` vitest project (happy-dom); the admin's fetch goes into the test Worker.
const admin = useAdminLifetime()
const host = admin.track(useCmsHost())

const mountAdmin = (path: string) => admin.mount(path, { fetch: host.fetch })

const button = (label: string) =>
  [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === label)
const input = (name: string) => document.querySelector<HTMLInputElement>(`[name="${name}"]`)
const type = (name: string, value: string) => {
  const field = input(name)!
  field.value = value
  field.dispatchEvent(new Event('input'))
}
const stored = async (id: string) => (await host.call<Page>('GET', `/pages/${id}`)).body

test('a field naming an unregistered widget fails composition', () => {
  const definitions = defineCms({
    sections: {
      banner: {
        label: 'Banner',
        fields: { tint: fields.text({ label: 'Tint', widget: 'swatch' }) },
      },
    },
    systemPages: {},
  })
  expect(() => cmsAdmin({ definitions })).toThrow(
    'field "tint" of section type "banner" uses the widget "swatch", which is not registered',
  )
  expect(() =>
    cmsAdmin({ definitions, widgets: { swatch: async () => ({ default: {} }) } }),
  ).not.toThrow()
})

test('pages list system pages; an editor edits the draft in generated forms and publishes', async () => {
  const created = (
    await host.create(
      page({ en: '/about', it: '/chi-siamo' }, [section('hero', { tone: 'light' })]),
    )
  ).body
  const text = mountAdmin('/admin/cms/pages')
  await expect.poll(text).toContain('Domovská stránka')
  expect(text()).toContain('Systémová stránka')
  expect(document.querySelector('nav')?.textContent).toContain('Stránky')

  history.replaceState(null, '', `/admin/cms/pages/${created.id}`)
  window.dispatchEvent(new PopStateEvent('popstate'))
  await expect.poll(() => input('sections.0.title.en')).toBeTruthy()
  // Localized fields get one tab per content locale; the custom widget is the host's.
  expect(input('sections.0.title.it')).toBeTruthy()
  await expect.poll(() => document.querySelector('input[type="color"]')).toBeTruthy()
  expect(text()).toContain('Farba zvýraznenia')

  type('sections.0.title.en', 'About us')
  type('locales.en.seo.title', 'About')
  type('locales.en.seo.keywords', 'about, team')
  type('locales.en.seo.canonical', 'https://example.test/about')
  type('locales.en.seo.jsonLd', '{"@type":"AboutPage"}')
  await saveDraft()
  await expect.poll(text).toContain('Koncept uložený.')
  const draft = await stored(created.id)
  expect(draft.draft.sections[0]?.data).toEqual({ title: { en: 'About us' }, tone: 'light' })
  expect(draft.draft.locales.en?.seo).toEqual({
    title: 'About',
    description: '',
    image: null,
    noindex: false,
    keywords: 'about, team',
    canonical: 'https://example.test/about',
    jsonLd: '{"@type":"AboutPage"}',
  })
  expect(draft.status).toBe('draft')

  button('Zverejniť')!.click()
  await expect.poll(text).toContain('Zverejnené.')
  expect((await stored(created.id)).status).toBe('published')
  // An editor's own page can be deleted; system pages offer no delete.
  const unpublish = await moreAction('Zrušiť zverejnenie')
  expect(unpublish.closest('[role="menu"]')!.textContent).toContain('Vymazať')
})

const choice = (label: string) =>
  [...document.querySelectorAll('[role="dialog"] button')].find((b) =>
    b.textContent?.includes(label),
  ) as HTMLButtonElement | undefined
const colorWidget = () => import('../../cms/ColorWidget.vue')
const openedPage = async () => {
  await expect.poll(() => location.pathname).toMatch(/^\/admin\/cms\/pages\/[0-9a-f-]{36}$/)
  return location.pathname.split('/').at(-1)!
}

test('a new page starts from a template: its sections open prefilled and already stored', async () => {
  const text = mountAdmin('/admin/cms/pages')
  await expect.poll(() => button('Nová stránka')).toBeDefined()
  button('Nová stránka')!.click()
  await expect.poll(() => choice('Vstupná stránka')).toBeDefined()
  expect(choice('Vstupná stránka')!.textContent).toContain('Úvodný blok, čísla a úvodný text.')
  expect(choice('Vstupná stránka')!.textContent).toContain('Úvodný blok, Stats, Formátovaný text')
  expect(choice('Prázdna stránka')).toBeDefined()

  choice('Vstupná stránka')!.click()
  const id = await openedPage()
  await expect.poll(() => input('sections.0.title.en')?.value).toBe('Welcome')
  expect(input('sections.0.title.it')?.value).toBe('Benvenuti')
  expect(text()).not.toContain('Neuložené zmeny')
  const { sections } = (await stored(id)).draft
  expect(sections.map(({ type, data }) => ({ type, data }))).toEqual([
    { type: 'hero', data: { title: { en: 'Welcome', it: 'Benvenuti' }, tone: 'dark' } },
    { type: 'stats', data: { count: 120, visible: true, note: 'Happy customers' } },
    { type: 'rich_text', data: { body: { en: '<p>Tell visitors what you offer.</p>' } } },
  ])
  expect(new Set(sections.map((s) => s.id)).size).toBe(3)
})

test('a blank page starts without sections', async () => {
  mountAdmin('/admin/cms/pages')
  await expect.poll(() => button('Nová stránka')).toBeDefined()
  button('Nová stránka')!.click()
  await expect.poll(() => choice('Prázdna stránka')).toBeDefined()
  choice('Prázdna stránka')!.click()
  expect((await stored(await openedPage())).draft.sections).toEqual([])
})

test('the template picker opens again without the failure of an earlier try', async () => {
  let offline = true
  admin.mount('/admin/cms/pages', {
    fetch: async (input, init) => {
      const request = new Request(input, init)
      if (offline && request.method === 'POST') throw new TypeError('Failed to fetch')
      return host.fetch(request)
    },
  })
  const dialog = () => document.querySelector('[role="dialog"]')
  const failure = () => dialog()?.querySelector('[role="alert"]')?.textContent
  await expect.poll(() => button('Nová stránka')).toBeDefined()
  button('Nová stránka')!.click()
  await expect.poll(() => choice('Vstupná stránka')).toBeDefined()
  choice('Vstupná stránka')!.click()
  await expect.poll(failure).toBe('Akcia zlyhala. Skúste to znova.')

  dialog()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  await expect.poll(dialog).toBeNull()
  button('Nová stránka')!.click()
  await expect.poll(() => choice('Vstupná stránka')).toBeDefined()
  expect(failure()).toBeUndefined()

  offline = false
  choice('Vstupná stránka')!.click()
  await openedPage()
})

test('without templates, a new page is created in one click', async () => {
  const definitions = { ...hostDefinitions, templates: {} }
  const modules = adminModules.map((module) =>
    module.id === 'cms' ? cmsAdmin({ definitions, widgets: { color: colorWidget } }) : module,
  )
  admin.mount('/admin/cms/pages', { fetch: host.fetch, modules })
  await expect.poll(() => button('Nová stránka')).toBeDefined()
  button('Nová stránka')!.click()
  expect((await stored(await openedPage())).draft.sections).toEqual([])
  expect(document.querySelector('[role="dialog"]')).toBeNull()
})

test('a system page offers no delete', async () => {
  const { body } = await host.call<{ rows: Array<{ id: string; systemKey: string | null }> }>(
    'GET',
    '/pages',
  )
  const home = body.rows.find((r) => r.systemKey === 'home')!
  const text = mountAdmin(`/admin/cms/pages/${home.id}`)
  await expect.poll(text).toContain('Zverejniť')
  expect(moreActions()).toBeNull()
  await expect.poll(text).toContain('Zatiaľ žiadne publikované revízie.')
})

test('a collection list filters by the fields its definition names and by language', async () => {
  const category = async (name: string) =>
    (
      await host.call<Item>('POST', '/collections/categories/items', {
        body: { locales: {}, data: { name: { en: name } } },
      })
    ).body.id
  const [news, law] = [await category('News'), await category('Law')]
  for (const data of [
    { title: { en: 'Listed A' }, categories: [news] },
    { title: { en: 'Listed B' }, categories: [law, news], kind: 'guide' },
    { title: { en: 'Listed C' } },
  ])
    await host.call('POST', '/collections/posts/items', { body: { locales: {}, data } })

  const text = mountAdmin('/admin/cms/collections/posts')
  await expect.poll(text).toContain('Listed C')
  const titles = () => ['Listed A', 'Listed B', 'Listed C'].filter((t) => text().includes(t))
  const filterControls = () =>
    [...document.querySelectorAll('section [aria-haspopup="listbox"]')].map((control) =>
      control.getAttribute('aria-label'),
    )
  expect(filterControls()).toEqual(['Kategórie', 'Druh', 'Jazyk', 'Stav', 'Vyhľadávače'])

  await pick('Kategórie', 'News')
  await expect.poll(titles).toEqual(['Listed A', 'Listed B'])
  await pick('Druh', 'Návod')
  await expect.poll(titles).toEqual(['Listed B'])
  button('Zrušiť filtre')!.click()
  await expect.poll(titles).toEqual(['Listed A', 'Listed B', 'Listed C'])

  history.replaceState(null, '', '/admin/cms/collections/categories')
  window.dispatchEvent(new PopStateEvent('popstate'))
  await expect.poll(text).toContain('Law')
  expect(filterControls()).toEqual(['Jazyk', 'Stav'])
})

test('a list opens in its default sort until a column header is clicked, and filters by yes and no', async () => {
  for (const [name, position, online] of [
    ['Alpha', 2, true],
    ['Gamma', 1, false],
    ['Beta', 3, undefined],
  ] as const)
    await host.call('POST', '/collections/topics/items', {
      body: {
        locales: {},
        data: { name: { en: name }, position, ...(online === undefined ? {} : { online }) },
      },
    })

  mountAdmin('/admin/cms/collections/topics')
  const names = () =>
    [...document.querySelectorAll('tbody tr')].flatMap(
      (row) => /Alpha|Beta|Gamma/.exec(row.textContent ?? '')?.[0] ?? [],
    )
  await expect.poll(names).toEqual(['Gamma', 'Alpha', 'Beta'])
  button('Názov')!.click()
  await expect.poll(names).toEqual(['Alpha', 'Beta', 'Gamma'])
  button('Názov')!.click()
  await expect.poll(names).toEqual(['Gamma', 'Beta', 'Alpha'])

  await pick('Online', 'Áno')
  await expect.poll(names).toEqual(['Alpha'])
  await pick('Online', 'Nie')
  await expect.poll(names).toEqual(['Gamma', 'Beta'])
})

test('a collection field named language filters apart from the Language filter', async () => {
  for (const [author, language, it] of [
    ['Ann', 'en', true],
    ['Bea', 'it', true],
    ['Cid', 'en', false],
  ] as const)
    await host.call('POST', '/collections/testimonials/items', {
      body: {
        locales: it ? {} : { it: unavailable },
        data: { quote: { en: 'Great' }, author, language },
      },
    })

  const text = mountAdmin('/admin/cms/collections/testimonials')
  await expect.poll(text).toContain('Cid')
  const authors = () => ['Ann', 'Bea', 'Cid'].filter((a) => text().includes(a))
  await pick('Written in', 'English')
  await expect.poll(authors).toEqual(['Ann', 'Cid'])
  await pick('Jazyk', 'Taliančina')
  await expect.poll(authors).toEqual(['Ann'])
})

async function pick(filter: string, option: string) {
  document.querySelector<HTMLElement>(`[aria-haspopup="listbox"][aria-label="${filter}"]`)!.click()
  const item = () =>
    [...document.querySelectorAll<HTMLElement>('[role="option"]')].find(
      (el) => el.textContent?.trim() === option,
    )
  await expect.poll(item).toBeDefined()
  item()!.click()
}

const unavailable = {
  path: '',
  available: false,
  seo: { title: '', description: '', image: null, noindex: false },
}
const rowOf = (title: string) =>
  [...document.querySelectorAll('tbody tr')].find((row) => row.textContent?.includes(title))
const chips = (title: string) =>
  [...(rowOf(title)?.querySelectorAll('[data-locale]') ?? [])].map((chip) =>
    chip.textContent?.trim(),
  )
const languageBox = (language: string) =>
  [...document.querySelectorAll<HTMLElement>('[role="checkbox"]')].find(
    (box) => document.querySelector(`label[for="${box.id}"]`)?.textContent?.trim() === language,
  )

test('the pages list shows each page in its languages and filters by language', async () => {
  const seo = (title: string) => ({ title, description: '', image: null, noindex: false })
  await host.create({
    locales: { it: { path: '/solo-pagina', available: true, seo: seo('Solo pagina') } },
    sections: [],
  })
  await host.create({
    locales: { en: { path: '/english-page', available: true, seo: seo('English page') } },
    sections: [],
  })

  const text = mountAdmin('/admin/cms/pages')
  await expect.poll(text).toContain('Solo pagina')
  expect(rowOf('Solo pagina')?.textContent).toContain('/it/solo-pagina')
  expect(chips('Solo pagina')).toEqual(['IT'])
  expect(chips('English page')).toEqual(['EN'])

  await pick('Jazyk', 'Taliančina')
  await expect.poll(() => rowOf('English page')).toBeUndefined()
  expect(rowOf('Solo pagina')).toBeDefined()
})

const stateSeeds = [
  { title: 'Open draft', noindex: false, published: false },
  { title: 'Hidden draft', noindex: true, published: false },
  { title: 'Hidden live', noindex: true, published: true },
]
const listedSeeds = () => stateSeeds.map((seed) => seed.title).filter((title) => rowOf(title))
const localesOf = (parent: string, { title, noindex }: (typeof stateSeeds)[number]) => ({
  en: locale(`${parent}/${title.toLowerCase().replace(' ', '-')}`, {
    seo: { title, description: '', image: null, noindex },
  }),
})
const filterByState = async () => {
  await expect.poll(listedSeeds).toEqual(['Open draft', 'Hidden draft', 'Hidden live'])
  await pick('Vyhľadávače', 'Skryté')
  await expect.poll(listedSeeds).toEqual(['Hidden draft', 'Hidden live'])
  await pick('Stav', 'Koncept')
  await expect.poll(listedSeeds).toEqual(['Hidden draft'])
  await pick('Vyhľadávače', 'Neskryté')
  await expect.poll(listedSeeds).toEqual(['Open draft'])
}

test('the pages list filters by status and by hidden from search engines', async () => {
  for (const seed of stateSeeds) {
    const { body } = await host.create({ locales: localesOf('/state', seed), sections: [] })
    if (seed.published) expect((await host.publish(body.id)).status).toBe(200)
  }
  mountAdmin('/admin/cms/pages')
  await filterByState()
})

test('a routed collection list filters by status and by hidden from search engines', async () => {
  for (const seed of stateSeeds) {
    const { body } = await host.call<Item>('POST', '/collections/posts/items', {
      body: { locales: localesOf('/blog', seed), data: { title: { en: seed.title } } },
    })
    if (seed.published) expect((await host.publishDraft(`/items/${body.id}`)).status).toBe(200)
  }
  mountAdmin('/admin/cms/collections/posts')
  await filterByState()
})

test('a collection list filters by language; an unrouted item edits its languages', async () => {
  const created = await host.call<Item>('POST', '/collections/categories/items', {
    body: { locales: { en: unavailable }, data: { name: { en: 'Solo cat', it: 'Solo gatto' } } },
  })
  await host.call('POST', '/collections/categories/items', {
    body: { locales: {}, data: { name: { en: 'Every cat' } } },
  })

  const text = mountAdmin('/admin/cms/collections/categories')
  await expect.poll(text).toContain('Solo gatto')
  expect(chips('Solo gatto')).toEqual(['IT'])
  expect(chips('Every cat')).toEqual(['EN', 'IT'])
  await pick('Jazyk', 'Angličtina')
  await expect.poll(() => rowOf('Solo gatto')).toBeUndefined()
  expect(rowOf('Every cat')).toBeDefined()

  history.replaceState(null, '', `/admin/cms/items/${created.body.id}`)
  window.dispatchEvent(new PopStateEvent('popstate'))
  await expect.poll(() => languageBox('Angličtina')).toBeDefined()
  expect(languageBox('Angličtina')!.getAttribute('aria-checked')).toBe('false')
  expect(languageBox('Taliančina')!.getAttribute('aria-checked')).toBe('true')
  languageBox('Angličtina')!.click()
  await saveDraft()
  await expect.poll(text).toContain('Koncept uložený.')
  const { body } = await host.call<Item>('GET', `/items/${created.body.id}`)
  expect(body.locales).toEqual(['en', 'it'])
})

test('the page editor turns a language on in its Languages control', async () => {
  const created = (await host.create(page({ en: '/lingue', it: '/lingue' }))).body
  await host.save(created.id, {
    ...created.draft,
    locales: { ...created.draft.locales, it: { ...created.draft.locales.it!, available: false } },
  })
  const text = mountAdmin(`/admin/cms/pages/${created.id}`)
  await expect.poll(() => languageBox('Taliančina')).toBeDefined()
  expect(languageBox('Taliančina')!.getAttribute('aria-checked')).toBe('false')
  expect(text()).not.toContain('Dostupná v tomto jazyku')
  languageBox('Taliančina')!.click()
  await saveDraft()
  await expect.poll(text).toContain('Koncept uložený.')
  expect((await stored(created.id)).locales).toEqual(['en', 'it'])
})
