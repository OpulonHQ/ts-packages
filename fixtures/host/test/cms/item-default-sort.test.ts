import { type CmsDefinitions, fields, type Item, type ItemSummary } from '@opulonjs/cms/api'
import { cms } from '@opulonjs/cms/server'
import { composeServer, core } from '@opulonjs/core'
import { emails } from '@opulonjs/emails/server'
import { media } from '@opulonjs/media/server'
import { users } from '@opulonjs/users/server'
import { beforeAll, expect, test } from 'vitest'
import { contentLocales, definitions } from '../../cms/definitions.ts'
import { locale, useCmsHost } from './helpers.ts'

const banners: CmsDefinitions['collections'][string] = {
  label: 'Banners',
  defaultSort: 'position:homepage:asc',
  filters: ['live'],
  fields: {
    name: fields.text({ label: 'Name' }),
    position: fields.number({ label: 'Position' }),
    'position:homepage': fields.number({ label: 'Position on the homepage' }),
    live: fields.boolean({ label: 'Live', localized: true }),
  },
}

const host = useCmsHost(
  composeServer({
    modules: [
      core(),
      emails({ from: 'Test <noreply@example.test>', brand: { name: 'Test' } }),
      users(),
      media({ widths: [320] }),
      cms({
        definitions: { ...definitions, collections: { ...definitions.collections, banners } },
      }),
    ],
    contentLocales,
  }),
)

const create = async (collection: string, data: Record<string, unknown>, locales = {}) => {
  const { status, body } = await host.call<Item>('POST', `/collections/${collection}/items`, {
    body: { locales, data },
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
  ['banners', 'position:asc'],
])('the %s list refuses the sort %s', async (collection, sort) => {
  const { status } = await host.call('GET', `/collections/${collection}/items?sort=${sort}`)
  expect(status).toBe(400)
})

test('a boolean filter lists the items that are on, or those off or without a value', async () => {
  expect(await titles('filter=online:true')).toEqual(['Tenth'])
  expect(await titles('filter=online:false')).toEqual(['First', 'Second', 'Unplaced'])
})

test('a localized boolean filters by the language the list shows the item in', async () => {
  const italianOnly = { en: locale('', { available: false }) }
  await create('banners', { name: { it: 'Acceso' }, live: { it: true } }, italianOnly)
  await create('banners', { name: { it: 'Spento' }, live: { en: true, it: false } }, italianOnly)
  await create('banners', { name: { en: 'On' }, live: { en: true, it: false } })
  await create('banners', { name: { en: 'Off' }, live: { it: true } })
  expect((await titles('filter=live:true', 'banners')).sort()).toEqual(['Acceso', 'On'])
  expect((await titles('filter=live:false', 'banners')).sort()).toEqual(['Off', 'Spento'])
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
