import type { ItemDocument, PublicItems } from '@opulonjs/cms/api'
import { beforeAll, expect, test } from 'vitest'
import { locale, useCmsHost } from './helpers.ts'

const host = useCmsHost()

const read = (query: string, collection = 'posts') =>
  host.call<PublicItems>('GET', `/collections/${collection}?${query}`, { as: null })
const search = async (text: string, query = '') => {
  const { status, body } = await read(`search=${encodeURIComponent(text)}${query}`)
  expect(status).toBe(200)
  expect(body.total).toBe(body.rows.length)
  return body.rows.map((row) => row.id)
}
const create = async (draft: ItemDocument, collection = 'posts') => {
  const created = await host.call<{ id: string }>('POST', `/collections/${collection}/items`, {
    body: draft,
  })
  expect(created.status).toBe(200)
  return created.body.id
}
const publish = async (draft: ItemDocument, collection?: string) => {
  const id = await create(draft, collection)
  expect((await host.publishDraft(`/items/${id}`)).status).toBe(200)
  return id
}
const post = (slug: string, data: ItemDocument['data']) =>
  publish({ locales: { en: locale(`/${slug}`), it: locale(`/${slug}`) }, data })

let inTitle: string
let inBoth: string
let inBody: string

beforeAll(async () => {
  inBoth = await post('both', {
    title: { en: 'Lease renewal' },
    body: { en: '<p>When a contract ends.</p>' },
    date: '2026-01-01',
  })
  inTitle = await post('title', {
    title: { en: 'Contract and LEASE checklist' },
    date: '2026-02-01',
  })
  inBody = await post('body', {
    title: { en: 'Moving house' },
    body: { en: '<p>Read the lease and the contract.</p>' },
    date: '2026-03-01',
  })
  await post('one-term', { title: { en: 'Lease only' } })
  await create({
    locales: { en: locale('/draft') },
    data: { title: { en: 'Draft lease contract' } },
  })
})

test('a search lists the items that hold every term, those with more terms in the title first', async () => {
  expect(await search('lease contract')).toEqual([inTitle, inBoth, inBody])
})
