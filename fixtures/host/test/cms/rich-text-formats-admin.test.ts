import type { Item } from '@opulonjs/cms/api'
import { expect, test } from 'vitest'
import { adminModules } from '../../admin/modules.ts'
import { useAdminLifetime } from '../admin-lifetime.ts'
import { page, saveDraft, section, useCmsHost } from './helpers.ts'

const admin = useAdminLifetime()
const host = admin.track(useCmsHost())

const toolbars = (label: string) =>
  [...document.querySelectorAll(`.ProseMirror[aria-label="${label}"]`)].map((editable) => {
    let editor = editable.parentElement
    while (editor && !editor.querySelector('button[aria-label="Tučné"]'))
      editor = editor.parentElement
    return [...(editor?.querySelectorAll('button[aria-label]') ?? [])].map((button) =>
      button.getAttribute('aria-label'),
    )
  })

const button = (name: string) =>
  [...document.querySelectorAll<HTMLButtonElement>('button')].find(
    (candidate) =>
      candidate.getAttribute('aria-label') === name || candidate.textContent.trim() === name,
  )

test('the post editor offers Highlight and Text colour after Strikethrough on Body, not on a list item answer', async () => {
  const post = (
    await host.call<Item>('POST', '/collections/posts/items', {
      body: {
        locales: {},
        data: {
          title: { en: 'Post' },
          body: { en: '<p>Body</p>' },
          faq: [{ id: crypto.randomUUID(), data: { answer: { en: '<p>Answer</p>' } } }],
        },
      },
    })
  ).body
  admin.mount(`/admin/cms/items/${post.id}`, { fetch: host.fetch, modules: adminModules })
  await expect.poll(() => toolbars('Odpoveď').length).toBeGreaterThan(0)
  await expect.poll(() => toolbars('Text').length).toBeGreaterThan(0)
  for (const labels of toolbars('Text'))
    expect(labels.slice(labels.indexOf('Prečiarknuté') + 1).slice(0, 2)).toEqual([
      'Zvýraznenie',
      'Farba textu',
    ])
  for (const labels of toolbars('Odpoveď')) {
    expect(labels).toContain('Prečiarknuté')
    expect(labels).not.toContain('Zvýraznenie')
    expect(labels).not.toContain('Farba textu')
  }
  button('Farba textu')?.click()
  await expect.poll(() => button('Sekundárna')).toBeDefined()
  expect(button('Primárna')).toBeDefined()
  expect(button('Odstrániť farbu')).toBeDefined()
})

test('a page rich text section offers the highlight colours the host names', async () => {
  const created = (
    await host.create(
      page({ en: `/formats-${crypto.randomUUID()}` }, [
        section('rich_text', { body: { en: '<p>Section</p>' } }),
      ]),
    )
  ).body
  admin.mount(`/admin/cms/pages/${created.id}`, { fetch: host.fetch, modules: adminModules })
  await expect.poll(() => toolbars('Text').length).toBeGreaterThan(0)
  for (const labels of toolbars('Text')) {
    expect(labels[labels.indexOf('Prečiarknuté') + 1]).toBe('Zvýraznenie')
    expect(labels).not.toContain('Farba textu')
  }
  button('Zvýraznenie')?.click()
  await expect.poll(() => button('Primárna')).toBeDefined()
  expect(button('Sekundárna')).toBeDefined()
})

test('a link picked from the headings of a page text reaches the published page with its heading', async () => {
  const path = `/anchors-${crypto.randomUUID()}`
  const created = (
    await host.create(
      page({ en: path }, [
        section('rich_text', { body: { en: '<p>Fees</p><h2>What it costs</h2>' } }),
      ]),
    )
  ).body
  const text = admin.mount(`/admin/cms/pages/${created.id}`, {
    fetch: host.fetch,
    modules: adminModules,
  })
  const editable = () => document.querySelector<HTMLElement>('.ProseMirror[aria-label="Text"]')
  await expect.poll(() => editable()?.textContent).toBe('FeesWhat it costs')
  let editor = editable()!.parentElement
  while (editor && !editor.querySelector('button[aria-label="Odkaz"]'))
    editor = editor.parentElement

  editable()!.focus()
  document.getSelection()?.selectAllChildren(editable()!.querySelector('p')!)
  document.dispatchEvent(new Event('selectionchange'))
  editor!.querySelector<HTMLButtonElement>('button[aria-label="Odkaz"]')!.click()
  await expect.poll(() => button('What it costs')).toBeDefined()
  button('What it costs')!.click()
  await saveDraft()
  await expect.poll(text).toContain('Koncept uložený.')

  await host.publish(created.id)
  const published = await host.publicFetch(
    `https://host.test/api/cms/resolve?path=${encodeURIComponent(path)}`,
  )
  const body = JSON.stringify(await published.json())
  const id = /<h2 id=\\"(h-[0-9a-f]{8})\\">What it costs<\/h2>/.exec(body)?.[1]
  expect(id).toBeDefined()
  expect(body).toContain(`href=\\"#${id}\\"`)
})
