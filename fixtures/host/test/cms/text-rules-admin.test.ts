import { cmsAdmin } from '@opulonjs/cms/admin'
import type { Item, Page } from '@opulonjs/cms/api'
import { expect, test } from 'vitest'
import { adminModules } from '../../admin/modules.ts'
import { useAdminLifetime } from '../admin-lifetime.ts'
import { chosenLanguage, page, saveDraft, section, shown, useCmsHost } from './helpers.ts'
import { definitions, rulesServer } from './text-rules-host.ts'

const admin = useAdminLifetime()
const host = admin.track(useCmsHost(rulesServer))
const modules = adminModules.map((module) =>
  module.id === 'cms' ? cmsAdmin({ definitions }) : module,
)
const open = (path: string) => admin.mount(`/admin/cms${path}`, { fetch: host.fetch, modules })

const input = (name: string) => document.querySelector<HTMLInputElement>(`[name="${name}"]`)
const type = async (name: string, value: string) => {
  await expect.poll(() => input(name)).toBeTruthy()
  input(name)!.value = value
  input(name)!.dispatchEvent(new Event('input'))
}
const alert = () => document.querySelector('[role="alert"]')?.textContent?.trim()

const topic = async (data: Record<string, unknown>) =>
  (await host.call<Item>('POST', '/collections/topics/items', { body: { locales: {}, data } })).body
    .id

test('a refused value names the field and the rule in the admin language and stays on screen', async () => {
  await topic({ key: 'divorce' })
  const id = await topic({ name: 'Custody' })
  const text = open(`/items/${id}`)
  await type('data.key', 'Child Custody')
  await saveDraft()
  await expect.poll(alert).toBe('Kľúč v URL: Použite malé písmená, číslice a pomlčky.')
  expect(input('data.key')!.value).toBe('Child Custody')

  await type('data.key', 'divorce')
  await saveDraft()
  await expect.poll(alert).toBe('Kľúč v URL: Túto hodnotu už má iná položka.')

  await type('data.key', 'child-custody')
  await saveDraft()
  await expect.poll(text).toContain('Koncept uložený.')
  expect((await host.call<Item>('GET', `/items/${id}`)).body.draft.data).toEqual({
    name: 'Custody',
    key: 'child-custody',
  })
})

test('a value refused in another content language names it and shows its control', async () => {
  await topic({ slogan: { it: 'Veloce' } })
  open(`/items/${await topic({ slogan: { en: 'Fast' } })}`)
  await type('data.slogan.it', 'Veloce')
  expect(shown('data.slogan.it')).toBe(false)
  await saveDraft()
  await expect.poll(alert).toBe('Slogan (Taliančina): Túto hodnotu už má iná položka.')
  await expect.poll(() => shown('data.slogan.it')).toBe(true)
  expect(chosenLanguage()).toBe('Taliančina')
})

test('a value refused in a list of a page section names the section and the item', async () => {
  const item = (code: string) => ({ id: crypto.randomUUID(), data: { code } })
  const { id } = (
    await host.create(
      page({ en: '/rooms' }, [section('rooms', { rooms: [item('AB'), item('CD')] })]),
    )
  ).body satisfies Page
  open(`/pages/${id}`)
  await type('sections.0.rooms.1.code', 'cd')
  await saveDraft()
  await expect
    .poll(alert)
    .toBe('1. Miestnosti › Zoznam miestností › Položka 2 › Kód: Dve veľké písmená, potom číslice.')
})
