import type { Item, ItemSummary } from '@opulonjs/cms/api'
import { beforeAll, expect, test } from 'vitest'
import { useCmsHost } from './helpers.ts'

const host = useCmsHost()

const create = async (collection: string, data: Record<string, unknown>) => {
  const { status, body } = await host.call<Item>('POST', `/collections/${collection}/items`, {
    body: { locales: {}, data },
  })
  expect(status).toBe(200)
  return body.id
}
const titles = async (query = '', collection = 'topics') => {
  const { status, body } = await host.call<{ rows: ItemSummary[]; total: number }>(
    'GET',
    `/collections/${collection}/items?${query}`,
  )
  expect(status).toBe(200)
  return body.rows.map((row) => row.title)
}

beforeAll(async () => {
  for (const [name, position] of [
    ['Tenth', 10],
    ['Unplaced', undefined],
    ['Second', 2],
    ['First', 1],
  ] as const)
    await create('topics', { name: { en: name }, ...(position === undefined ? {} : { position }) })
})

test('a list without a sort opens in the order of the default sort field', async () => {
  expect(await titles()).toEqual(['First', 'Second', 'Tenth', 'Unplaced'])
})
