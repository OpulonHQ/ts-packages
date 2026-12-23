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
const run = () => crypto.randomUUID()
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
  const post = await host.call<Item>('POST', '/collections/posts/items', {
    body: {
      locales: { it: locale(path) },
      data: { title: { it: 'Notizia' }, body: { it: '<p>parola</p><h3 id="dove">Dove</h3>' } },
    },
  })
  const reading = admin.mount(`/admin/cms/items/${post.body.id}`, { fetch: host.fetch })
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
