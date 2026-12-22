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

const topics: Record<string, string> = {}
beforeAll(async () => {
  for (const [name, data] of [
    ['Tenth', { position: 10, online: true }],
    ['Unplaced', {}],
    ['Second', { position: 2, online: false }],
    ['First', { position: 1, online: null }],
  ] as const)
    topics[name] = await create('topics', { name: { en: name }, ...data })
})

test('a list without a sort opens in the order of the default sort field', async () => {
  expect(await titles()).toEqual(['First', 'Second', 'Tenth', 'Unplaced'])
})

test('the default sort field sorts both ways, items without a value last', async () => {
  expect(await titles('sort=position:asc')).toEqual(['First', 'Second', 'Tenth', 'Unplaced'])
  expect(await titles('sort=position:desc')).toEqual(['Tenth', 'Second', 'First', 'Unplaced'])
})

test('the named columns still sort a list that has a default sort', async () => {
  expect(await titles('sort=title')).toEqual(['Unplaced', 'Tenth', 'Second', 'First'])
  expect(await titles('sort=updatedAt')).toEqual(['First', 'Second', 'Unplaced', 'Tenth'])
  expect(await titles('sort=updatedAt&direction=asc')).toEqual([
    'Tenth',
    'Unplaced',
    'Second',
    'First',
  ])
})

test('a list without a default sort opens with the latest update first', async () => {
  const older = await create('categories', { name: { en: 'Older' } })
  await create('categories', { name: { en: 'Newer' } })
  expect(await titles('', 'categories')).toEqual(['Newer', 'Older'])
  await host.saveDraft(`/items/${older}`, { locales: {}, data: { name: { en: 'Oldest' } } })
  expect(await titles('', 'categories')).toEqual(['Oldest', 'Newer'])
})

test.each([
  ['topics', 'online:asc'],
  ['topics', 'nope:asc'],
  ['topics', 'position:up'],
  ['topics', 'position'],
  ['posts', 'date:asc'],
])('the %s list refuses the sort %s', async (collection, sort) => {
  const { status } = await host.call('GET', `/collections/${collection}/items?sort=${sort}`)
  expect(status).toBe(400)
})

test('a boolean filter lists the items that are on, or those off or without a value', async () => {
  expect(await titles('filter=online:true')).toEqual(['Tenth'])
  expect(await titles('filter=online:false')).toEqual(['First', 'Second', 'Unplaced'])
})

test('items with the same position neither repeat nor go missing across pages', async () => {
  const tied: Array<string> = []
  for (const name of ['Tied A', 'Tied B', 'Tied C', 'Tied D', 'Tied E'])
    tied.push(await create('topics', { name: { en: name }, position: 5 }))
  const ascending = [...tied].sort()
  for (const [direction, expected] of [
    ['asc', ascending],
    ['desc', [...ascending].reverse()],
  ] as const) {
    const pages = await Promise.all(
      [1, 2, 3].map((page) =>
        host.call<{ rows: ItemSummary[] }>(
          'GET',
          `/collections/topics/items?search=Tied&sort=position:${direction}&perPage=2&page=${page}`,
        ),
      ),
    )
    expect(pages.flatMap((page) => page.body.rows.map((row) => row.id))).toEqual(expected)
  }
})

test('the list follows the draft, so a new position counts before it is published', async () => {
  expect((await host.publishDraft(`/items/${topics['Tenth']}`)).status).toBe(200)
  await host.saveDraft(`/items/${topics['Tenth']}`, {
    locales: {},
    data: { name: { en: 'Tenth' }, position: 0 },
  })
  expect((await titles())[0]).toBe('Tenth')
})
