import type { Page, SiteSettings } from '@opulonjs/cms/api'
import { expect, test } from 'vitest'
import { adminModules } from '../../admin/modules.ts'
import { useAdminLifetime } from '../admin-lifetime.ts'
import { chooseLanguage, page, saveDraft, section, shown, useCmsHost } from './helpers.ts'

const admin = useAdminLifetime()
const host = admin.track(useCmsHost())

const input = (name: string) => document.querySelector<HTMLInputElement>(`[name="${name}"]`)
const type = (name: string, value: string) => {
  const field = input(name)!
  field.value = value
  field.dispatchEvent(new Event('input'))
}
const description = (el: Element | null | undefined) =>
  (el?.getAttribute('aria-describedby') ?? '')
    .split(' ')
    .map((id) => document.getElementById(id))
    .map((target) => (target?.classList.contains('sr-only') ? '(hidden)' : target?.textContent))
    .join(' ')
    .trim()
const group = (label: string) =>
  [...document.querySelectorAll('fieldset')].find((el) =>
    el.querySelector('legend')?.textContent?.trim().startsWith(label),
  )

test('a private field in a list item says it is not public, in the language shown, and saves', async () => {
  const card = { id: crypto.randomUUID(), data: { title: { en: 'A' }, supplier: { en: 'Old' } } }
  const created = (
    await host.create(page({ en: '/private-admin' }, [section('cards', { cards: [card] })]))
  ).body
  const text = admin.mount(`/admin/cms/pages/${created.id}`, {
    fetch: host.fetch,
    modules: adminModules,
  })
  const name = 'sections.0.cards.0.supplier'
  await expect.poll(() => input(`${name}.en`)?.value).toBe('Old')
  expect(description(input(`${name}.en`))).toBe('Neverejné · Angličtina')
  expect(description(input('sections.0.cards.0.title.en'))).toBe('(hidden)')
  chooseLanguage('Taliančina')
  await expect.poll(() => shown(`${name}.it`)).toBe(true)
  expect(description(input(`${name}.it`))).toBe('Neverejné · Taliančina')

  type(`${name}.it`, 'Nuovo')
  await saveDraft()
  await expect.poll(text).toContain('Koncept uložený.')
  const stored = (await host.call<Page>('GET', `/pages/${created.id}`)).body
  expect(stored.draft.sections[0]?.data.cards).toEqual([
    { ...card, data: { ...card.data, supplier: { en: 'Old', it: 'Nuovo' } } },
  ])
})

test('a private link and a private list in the site settings say they are not public', async () => {
  await host.saveDraft('/settings', {
    data: { discounts: [{ id: crypto.randomUUID(), data: { code: 'GROUP', price: 90 } }] },
  })
  const text = admin.mount('/admin/cms/settings', { fetch: host.fetch, modules: adminModules })
  await expect.poll(() => input('data.discounts.0.code')?.value).toBe('GROUP')
  expect(description(group('Rezervačný odkaz'))).toBe('Neverejné · Všetky jazyky')
  expect(description(group('Zľavy'))).toBe('Neverejné')
  expect(description(group('Pobočky'))).toBe('')

  type('data.discounts.0.code', 'GROUP-2')
  await saveDraft()
  await expect.poll(text).toContain('Koncept uložený.')
  const { body } = await host.call<SiteSettings>('GET', '/settings')
  expect(body.draft.data.discounts).toMatchObject([{ data: { code: 'GROUP-2', price: 90 } }])
})
