import type { Item, ItemPreview, PagePreview } from '@opulonjs/cms/api'
import { expect, onTestFinished, test, vi } from 'vitest'
import { adminModules } from '../../admin/modules.ts'
import { useAdminLifetime } from '../admin-lifetime.ts'
import { locale, page, section, useCmsHost } from './helpers.ts'

const admin = useAdminLifetime()
const host = admin.track(useCmsHost())
const mountAdmin = (path: string, fetch = host.fetch) =>
  admin.mount(path, { fetch, modules: adminModules })

const button = (label: string) =>
  [...document.querySelectorAll('button')].find((b) => b.textContent?.trim() === label)
const press = async (label: string) => {
  await expect.poll(() => button(label)?.disabled).toBe(false)
  button(label)!.click()
}
const dialog = () => document.querySelector('[role="dialog"]')
const said = () => dialog()?.textContent ?? ''
const clipboard = () => {
  const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue()
  onTestFinished(() => writeText.mockRestore())
  return writeText
}
const createPage = async () =>
  (
    await host.create(
      page({ en: `/share-${crypto.randomUUID()}` }, [
        section('hero', { title: { en: 'Handed over' } }),
      ]),
    )
  ).body
const visit = async <Body = PagePreview>(kind: 'pages' | 'items', address: string) => {
  const { searchParams } = new URL(address)
  const path = `/${kind}/${searchParams.get('preview')}/preview`
  return host.call<Body>('GET', `${path}?token=${searchParams.get('token')}`, { as: null })
}

test('the page editor copies a share link of the draft, says when it expires and revokes it', async () => {
  const writeText = clipboard()
  const created = await createPage()
  mountAdmin(`/admin/cms/pages/${created.id}`)

  await press('Zdieľať koncept')
  await expect.poll(said).toContain('Zatiaľ žiadny odkaz na zdieľanie.')
  expect(button('Zrušiť odkaz')).toBeUndefined()

  await press('Kopírovať odkaz na zdieľanie')
  await expect.poll(said).toContain('Odkaz je v schránke.')
  const [first] = writeText.mock.calls[0]!
  expect(first).toContain(`${location.origin}/site/?preview=${created.id}&locale=en&token=`)
  const opened = await visit('pages', first)
  expect(opened.body.sections).toMatchObject([{ data: { title: 'Handed over' } }])
  const inAWeek = new Intl.DateTimeFormat('sk', { dateStyle: 'medium' }).format(
    Date.now() + 7 * 86_400_000,
  )
  expect(said()).toContain(`Aktuálny odkaz funguje do ${inAWeek}`)

  await press('Kopírovať nový odkaz')
  await expect.poll(() => writeText.mock.calls.length).toBe(2)
  const [second] = writeText.mock.calls[1]!
  expect((await visit('pages', first)).status).toBe(401)
  expect((await visit('pages', second)).status).toBe(200)

  await press('Zrušiť odkaz')
  await expect.poll(said).toContain('Odkaz už nefunguje.')
  expect(said()).toContain('Zatiaľ žiadny odkaz na zdieľanie.')
  expect((await visit('pages', second)).status).toBe(401)
})

test('a routed item is shared from its editor, and its link is found again on reopening', async () => {
  const writeText = clipboard()
  const post = (
    await host.call<Item>('POST', '/collections/posts/items', {
      body: {
        locales: { en: locale(`/blog/${crypto.randomUUID()}`) },
        data: { title: { en: 'Handed over post' } },
      },
    })
  ).body
  mountAdmin(`/admin/cms/items/${post.id}`)
  await press('Zdieľať koncept')
  await press('Kopírovať odkaz na zdieľanie')
  await expect.poll(said).toContain('Odkaz je v schránke.')
  const [address] = writeText.mock.calls[0]!
  expect(address).toContain('&collection=posts&token=')
  expect((await visit<ItemPreview>('items', address)).body.data).toMatchObject({
    title: 'Handed over post',
  })

  dialog()!.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
  await expect.poll(dialog).toBeNull()
  await press('Zdieľať koncept')
  await expect.poll(said).toContain('Aktuálny odkaz funguje do')
  expect(said()).not.toContain('Odkaz je v schránke.')
})

test('a share link the clipboard refuses is shown once to copy by hand', async () => {
  clipboard().mockRejectedValue(new Error('denied'))
  const created = await createPage()
  mountAdmin(`/admin/cms/pages/${created.id}`)
  await press('Zdieľať koncept')
  await press('Kopírovať odkaz na zdieľanie')
  await expect.poll(said).toContain('Odkaz je pripravený nižšie.')
  const shown = document.querySelector<HTMLInputElement>('input[aria-label="Odkaz na zdieľanie"]')!
  expect(shown.readOnly).toBe(true)
  expect((await visit('pages', shown.value)).status).toBe(200)
})

test('someone who may edit but not publish can share; a viewer cannot, nor can an unrouted item be shared', async () => {
  const created = await createPage()
  const link = () =>
    [...document.querySelectorAll('a')].find((a) => a.textContent?.trim() === 'Zobraziť koncept')
  const editing = mountAdmin(
    `/admin/cms/pages/${created.id}`,
    host.fetchAs(['cms.pages.view', 'cms.pages.edit']),
  )
  await expect.poll(() => button('Zdieľať koncept')).toBeDefined()
  editing.unmount()

  const viewing = mountAdmin(`/admin/cms/pages/${created.id}`, host.fetchAs(['cms.pages.view']))
  await expect.poll(link).toBeDefined()
  expect(button('Zdieľať koncept')).toBeUndefined()
  viewing.unmount()

  const category = await host.call<Item>('POST', '/collections/categories/items', {
    body: { locales: {}, data: { name: { en: 'Unrouted' } } },
  })
  mountAdmin(`/admin/cms/items/${category.body.id}`)
  await expect
    .poll(() => document.querySelector<HTMLInputElement>('[name="data.name.en"]')?.value)
    .toBe('Unrouted')
  expect(button('Zdieľať koncept')).toBeUndefined()
})
