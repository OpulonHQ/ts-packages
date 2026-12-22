import type { Item } from '@opulonjs/cms/api'
import { expect, test } from 'vitest'
import { adminModules } from '../../admin/modules.ts'
import { useAdminLifetime } from '../admin-lifetime.ts'
import { files } from '../media/helpers.ts'
import { locale, saveDraft, useCmsHost } from './helpers.ts'

const admin = useAdminLifetime()
const host = admin.track(useCmsHost())

const editable = () => document.querySelector<HTMLElement>('.ProseMirror[aria-label="Text"]')
const toolbar = () => {
  let editor = editable()?.parentElement
  while (editor && !editor.querySelector('button[aria-label="Tučné"]'))
    editor = editor.parentElement
  return editor
}
const imageButton = () =>
  toolbar()?.querySelector<HTMLButtonElement>('button[aria-label="Obrázok"]')
const button = (label: string) =>
  [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === label)
const libraryRow = (filename: string) =>
  [...document.querySelectorAll<HTMLElement>('[role="dialog"] tbody tr')].find((row) =>
    row.textContent?.includes(filename),
  )

const createPost = async (body: string) =>
  (
    await host.call<Item>('POST', '/collections/posts/items', {
      body: {
        locales: { en: locale(`/images-${crypto.randomUUID()}`) },
        data: { title: { en: 'Post' }, body: { en: body } },
      },
    })
  ).body
const storedBody = async (id: string) =>
  ((await host.call<Item>('GET', `/items/${id}`)).body.draft.data.body as { en?: string }).en
const mount = (id: string) =>
  admin.mount(`/admin/cms/items/${id}`, { fetch: host.fetch, modules: adminModules })

const cursorIn = (selector: string) => {
  editable()!.focus()
  document.getSelection()?.collapse(editable()!.querySelector(selector)!.firstChild, 1)
  document.dispatchEvent(new Event('selectionchange'))
}

test('an image picked from the library lands in the text, and saving leaves nothing unsaved', async () => {
  const lake = await host.upload(files.png(80, 60), 'lake.png', { en: 'A lake' })
  const post = await createPost('<p>a</p>')
  const text = mount(post.id)
  await expect.poll(() => editable()?.textContent).toBe('a')
  cursorIn('p')

  imageButton()!.click()
  await expect.poll(() => libraryRow('lake.png')).toBeDefined()
  libraryRow('lake.png')!.click()
  await expect
    .poll(() => editable()?.querySelector('img')?.getAttribute('src'))
    .toBe(`/media/${lake}/1/lake.png`)
  await expect.poll(() => document.querySelector('[role="dialog"]')).toBeNull()

  await saveDraft()
  await expect.poll(text).toContain('Koncept uložený.')
  expect(await storedBody(post.id)).toBe(`<p>a</p><img data-media="${lake}"><p></p>`)
  await expect.poll(() => button('Zahodiť')).toBeUndefined()
})

test('a stored image shows when the post opens, and Backspace on it removes it', async () => {
  const lake = await host.upload(files.png(80, 60), 'lake.png')
  const post = await createPost(`<p>a</p><img data-media="${lake}"><p>b</p>`)
  const text = mount(post.id)
  const image = () => editable()?.querySelector('img')
  await expect.poll(() => image()?.getAttribute('src')).toBe(`/media/${lake}/1/lake.png`)
  expect(image()?.alt).toBe('lake.png')
  expect(button('Zahodiť')).toBeUndefined()

  const { editor } = editable() as unknown as {
    editor: { commands: { setNodeSelection: (position: number) => boolean } }
  }
  editor.commands.setNodeSelection(3)
  editable()!.dispatchEvent(
    new KeyboardEvent('keydown', { key: 'Backspace', bubbles: true, cancelable: true }),
  )
  await expect.poll(image).toBeNull()
  await saveDraft()
  await expect.poll(text).toContain('Koncept uložený.')
  expect(await storedBody(post.id)).toBe('<p>a</p><p>b</p>')
})

test('a text whose field has no images has no Image button', async () => {
  const post = (
    await host.call<Item>('POST', '/collections/posts/items', {
      body: {
        locales: {},
        data: {
          title: { en: 'Post' },
          faq: [{ id: crypto.randomUUID(), data: { answer: { en: '<p>Answer</p>' } } }],
        },
      },
    })
  ).body
  mount(post.id)
  const answer = () => document.querySelector('.ProseMirror[aria-label="Odpoveď"]')
  await expect.poll(() => answer()?.textContent).toBe('Answer')
  await expect.poll(() => imageButton()).toBeTruthy()
  let editor = answer()!.parentElement
  while (editor && !editor.querySelector('button[aria-label="Tučné"]'))
    editor = editor.parentElement
  expect(editor!.querySelector('button[aria-label="Obrázok"]')).toBeNull()
})
