import type { Item, Page } from '@opulonjs/cms/api'
import { expect, onTestFinished, test, vi } from 'vitest'
import { useAdminLifetime } from '../admin-lifetime.ts'
import { chooseLanguage, locale, page, saveDraft, section, useCmsHost } from './helpers.ts'

const admin = useAdminLifetime()
const host = admin.track(useCmsHost())

const clipboard = () => {
  const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue()
  onTestFinished(() => writeText.mockRestore())
  return writeText
}
const editable = () =>
  [...document.querySelectorAll<HTMLElement>('.ProseMirror[aria-label="Text"]')].find((editor) =>
    editor.checkVisibility(),
  )
const button = (name: string, root: ParentNode = document) =>
  [...root.querySelectorAll('button')].find(
    (candidate) =>
      candidate.getAttribute('aria-label') === name || candidate.textContent.trim() === name,
  )
const dialog = () => document.querySelector('[role="dialog"]')
const input = (name: string) => document.querySelector<HTMLInputElement>(`input[name="${name}"]`)
const fill = (field: HTMLInputElement, value: string) => {
  field.value = value
  field.dispatchEvent(new Event('input'))
}
const openLink = async (text: string) => {
  await expect.poll(() => editable()?.textContent).toBe(text)
  const editor = editable()!
  editor.focus()
  document.getSelection()?.selectAllChildren(editor.querySelector('p')!)
  document.dispatchEvent(new Event('selectionchange'))
  let toolbar = editor.parentElement
  while (toolbar && !button('Odkaz', toolbar)) toolbar = toolbar.parentElement
  button('Odkaz', toolbar!)!.click()
  await expect.poll(dialog).not.toBeNull()
}
const address = () => dialog()!.querySelector<HTMLInputElement>('input[type="url"]')!
const copyAddress = async (heading: string) => {
  button(`Kopírovať adresu nadpisu: ${heading}`, dialog()!)!.click()
  await expect.poll(() => dialog()?.textContent).toContain(`Adresa skopírovaná: ${heading}`)
}
const search = (text: string) => {
  const field = dialog()!.querySelector<HTMLInputElement>(
    'input[aria-label="Nájsť stránku alebo položku"]',
  )
  if (!field) throw new Error('the link dialog has no search')
  fill(field, text)
  return field
}
const results = () =>
  [...(dialog()?.querySelectorAll('[aria-label="Stránky a položky"] button') ?? [])].filter(
    (found) => !found.closest('[aria-label^="Nadpisy:"]'),
  ) as Array<HTMLButtonElement>
const result = (title: string) => results().find((found) => found.textContent.includes(title))
const pick = async (title: string) => {
  await expect.poll(() => result(title)).toBeDefined()
  result(title)!.click()
}
const targetHeadings = () =>
  [...(dialog()?.querySelectorAll<HTMLButtonElement>('[aria-label^="Nadpisy:"] button') ?? [])].map(
    (found) => found.textContent.trim(),
  )
const said = () => dialog()?.querySelector('[data-link-target] [role="status"]')?.textContent.trim()

const run = () => crypto.randomUUID()
const titled = (path: string, title: string) =>
  locale(path, { seo: { title, description: '', image: null, noindex: false } })
const createPost = async (locales: Item['draft']['locales'], data: Record<string, unknown>) =>
  (await host.call<Item>('POST', '/collections/posts/items', { body: { locales, data } })).body
const textPage = async (paths: { en: string; it?: string }, body: Record<string, string>) =>
  (await host.create(page(paths, [section('rich_text', { body })]))).body
const mountPage = ({ id }: Page) => admin.mount(`/admin/cms/pages/${id}`, { fetch: host.fetch })
const storedBody = async ({ id }: Page) =>
  (await host.call<Page>('GET', `/pages/${id}`)).body.draft.sections[0]!.data.body

test('a heading of a page in a second language is copied at the path on screen in that language, and its new id is saved', async () => {
  const writeText = clipboard()
  const to = `/listino-${run()}`
  const created = await textPage(
    { en: `/prices-${run()}`, it: `/prezzi-${run()}` },
    { en: '<p>word</p>', it: '<p>parola</p><h2>Costi</h2>' },
  )
  const text = mountPage(created)
  await expect.poll(() => editable()?.textContent).toBe('word')
  chooseLanguage('Taliančina')
  fill(input('locales.it.path')!, to)

  await openLink('parolaCosti')
  await copyAddress('Costi')
  const [copied] = writeText.mock.calls[0]!
  expect(copied).toMatch(new RegExp(`^/it${to}#h-[0-9a-f]{8}$`))

  await saveDraft()
  await expect.poll(text).toContain('Koncept uložený.')
  expect(await storedBody(created)).toEqual({
    en: '<p>word</p>',
    it: `<p>parola</p><h2 id="${copied.split('#')[1]}">Costi</h2>`,
  })
})

test('a heading of a published page is copied at the published path while a new path waits for publishing', async () => {
  const writeText = clipboard()
  const path = `/live-${run()}`
  const created = await textPage({ en: path }, { en: '<p>word</p><h2 id="fees">Fees</h2>' })
  expect((await host.publish(created.id)).status).toBe(200)
  const moved = { ...created.draft, locales: { en: locale(`/next-${run()}`) } }
  expect((await host.save(created.id, moved)).status).toBe(200)

  mountPage(created)
  await openLink('wordFees')
  await copyAddress('Fees')
  expect(writeText.mock.calls).toEqual([[`${path}#fees`]])
})

test('the copied address of an item heading is stored unchanged when it is pasted as a link in another text', async () => {
  const writeText = clipboard()
  const path = `/blog/${run()}`
  const post = await createPost(
    { it: locale(path) },
    { title: { it: 'Notizia' }, body: { it: '<p>parola</p><h3 id="dove">Dove</h3>' } },
  )
  const reading = admin.mount(`/admin/cms/items/${post.id}`, { fetch: host.fetch })
  await expect.poll(() => input('data.title.it')?.value).toBe('Notizia')
  chooseLanguage('Taliančina')
  await openLink('parolaDove')
  await copyAddress('Dove')
  const [copied] = writeText.mock.calls[0]!
  expect(copied).toBe(`/it${path}#dove`)
  reading.unmount()

  const other = await textPage({ en: `/other-${run()}` }, { en: '<p>word</p>' })
  const text = mountPage(other)
  await openLink('word')
  fill(address(), copied)
  button('Použiť', dialog()!)!.click()
  await expect.poll(() => editable()?.querySelector('a')?.getAttribute('href')).toBe(copied)
  await saveDraft()
  await expect.poll(text).toContain('Koncept uložený.')
  expect(await storedBody(other)).toEqual({ en: `<p><a href="${copied}">word</a></p>` })
})

test('an editor finds an item in the language being edited and links to one of its headings', async () => {
  const id = run()
  const post = await createPost(
    { en: locale(`/blog/news-${id}`), it: locale(`/blog/notizie-${id}`) },
    {
      title: { en: `News ${id}`, it: `Notizie ${id}` },
      body: { it: '<h2 id="dove">Dove</h2><h3 id="quando">Quando</h3>' },
    },
  )
  expect((await host.publishDraft(`/items/${post.id}`)).status).toBe(200)
  await createPost({ en: locale(`/blog/only-${id}`) }, { title: { en: `Notizie only ${id}` } })
  const created = await textPage(
    { en: `/from-${id}`, it: `/da-${id}` },
    { en: '<p>word</p>', it: '<p>parola</p>' },
  )
  const text = mountPage(created)
  await expect.poll(() => editable()?.textContent).toBe('word')
  chooseLanguage('Taliančina')
  await openLink('parola')

  search(`notizie ${id}`)
  await pick(`Notizie ${id}`)
  await expect.poll(targetHeadings).toEqual(['Dove', 'Quando'])
  expect(results().map((found) => found.textContent)).toEqual([expect.stringContaining('Články')])
  expect(result(`Notizie ${id}`)!.getAttribute('aria-pressed')).toBe('true')
  expect(address().value).toBe(`/it/blog/notizie-${id}`)
  button('Quando', dialog()!)!.click()
  await expect.poll(() => address().value).toBe(`/it/blog/notizie-${id}#quando`)
  expect(editable()?.querySelector('a')).toBeNull()

  button('Použiť', dialog()!)!.click()
  await saveDraft()
  await expect.poll(text).toContain('Koncept uložený.')
  expect(await storedBody(created)).toEqual({
    en: '<p>word</p>',
    it: `<p><a href="/it/blog/notizie-${id}#quando">parola</a></p>`,
  })
})

test('a page is found by its path and linked itself when no heading is picked, and Enter in the search stores nothing', async () => {
  const id = run()
  await host.create(page({ en: `/plain-${id}` }))
  const created = await textPage({ en: `/from-${id}` }, { en: '<p>word</p>' })
  mountPage(created)
  await openLink('word')

  search(`nothing-${id}`)
  await expect.poll(said).toBe('Nič sa nenašlo.')
  search('domovská')
  await expect.poll(() => result('Domovská stránka')).toBeDefined()
  const field = search(`/PLAIN-${id}`)
  const enter = new KeyboardEvent('keydown', { key: 'Enter', bubbles: true, cancelable: true })
  expect(field.dispatchEvent(enter)).toBe(false)
  expect(dialog()).not.toBeNull()
  await pick(`/plain-${id}`)
  await expect.poll(said).toBe('Nie sú tu žiadne nadpisy, na ktoré sa dá odkázať.')
  expect(result(`/plain-${id}`)!.textContent).toContain('Stránka')
  button('Použiť', dialog()!)!.click()
  await expect.poll(() => editable()?.querySelector('a')?.getAttribute('href')).toBe(`/plain-${id}`)
})

test('a published page offers its published headings and says when some of them cannot be linked to yet', async () => {
  const id = run()
  const target = await textPage(
    { en: `/live-${id}` },
    { en: '<h2 id="live">Live</h2><h2>Old</h2>' },
  )
  expect((await host.publish(target.id)).status).toBe(200)
  await host.save(target.id, {
    ...target.draft,
    locales: { en: locale(`/next-${id}`) },
    sections: [section('rich_text', { body: { en: '<h2 id="next">Next</h2>' } })],
  })
  mountPage(await textPage({ en: `/from-${id}` }, { en: '<p>word</p>' }))
  await openLink('word')
  search(`/next-${id}`)
  await pick(`/next-${id}`)
  await expect.poll(targetHeadings).toEqual(['Live'])
  expect(address().value).toBe(`/live-${id}`)
  expect(said()).toContain('Niektoré nadpisy chýbajú')
})

test('the answer of an older search or an older pick is not applied', async () => {
  const id = run()
  const [first, second] = [
    await createPost({ en: locale(`/blog/first-${id}`) }, { title: { en: `First ${id}` } }),
    await createPost({ en: locale(`/blog/second-${id}`) }, { title: { en: `Second ${id}` } }),
  ]
  const [searchGate, pickGate] = [admin.gate(), admin.gate()]
  const held: Array<string> = []
  const fetch: typeof globalThis.fetch = async (input, init) => {
    const url = new URL(new Request(input, init).url)
    const response = await host.fetch(input, init)
    const gate =
      url.searchParams.get('search') === `First ${id}`
        ? searchGate
        : url.pathname.endsWith(`/items/${first.id}`)
          ? pickGate
          : undefined
    if (gate) {
      held.push(url.pathname)
      await gate.park()
    }
    return response
  }
  const from = await textPage({ en: `/from-${id}` }, { en: '<p>word</p>' })
  admin.mount(`/admin/cms/pages/${from.id}`, { fetch })
  await openLink('word')

  search(`First ${id}`)
  await expect.poll(() => held).toHaveLength(1)
  search(`Second ${id}`)
  await expect.poll(() => result(`Second ${id}`)).toBeDefined()
  searchGate.resolve()
  await admin.settled()
  expect(result(`First ${id}`)).toBeUndefined()
  expect(result(`Second ${id}`)).toBeDefined()

  search(id)
  await pick(`First ${id}`)
  await expect.poll(() => held).toHaveLength(2)
  result(`Second ${id}`)!.click()
  await expect.poll(() => address().value).toBe(`/blog/second-${id}`)
  pickGate.resolve()
  await admin.settled()
  expect(address().value).toBe(`/blog/second-${id}`)
  expect(result(`First ${id}`)!.getAttribute('aria-pressed')).toBe('false')
  expect(second.path).toBe(`/blog/second-${id}`)
})

test('the search offers only what the editor may view, and a failed one is announced', async () => {
  const id = run()
  await createPost({ en: locale(`/blog/both-${id}`) }, { title: { en: `Both post ${id}` } })
  const from = await host.create({
    locales: { en: titled(`/both-${id}`, `Both page ${id}`) },
    sections: [section('rich_text', { body: { en: '<p>word</p>' } })],
  })
  const asked: Array<string> = []
  let failing = false
  const asPages = host.fetchAs(['cms.pages.view', 'cms.pages.edit'])
  admin.mount(`/admin/cms/pages/${from.body.id}`, {
    fetch: async (input, init) => {
      const { pathname } = new URL(new Request(input, init).url)
      asked.push(pathname)
      return failing && pathname.endsWith('/cms/pages')
        ? new Response('down', { status: 503 })
        : asPages(input, init)
    },
  })
  await openLink('word')
  search(id)
  await expect.poll(() => result(`Both page ${id}`)).toBeDefined()
  expect(results()).toHaveLength(1)
  expect(asked.filter((path) => path.includes('/collections/'))).toEqual([])

  failing = true
  search(`page ${id}`)
  await expect
    .poll(() => dialog()?.querySelector('[role="alert"]')?.textContent.trim())
    .toBe('Akcia zlyhala. Skúste to znova.')
})
