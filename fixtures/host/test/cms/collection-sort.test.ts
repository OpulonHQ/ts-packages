import { fields, type Item, type PublicItems } from '@opulonjs/cms/api'
import { cms } from '@opulonjs/cms/server'
import { createCmsClient } from '@opulonjs/cms/site'
import { composeServer, core } from '@opulonjs/core'
import { emails } from '@opulonjs/emails/server'
import { media } from '@opulonjs/media/server'
import { users } from '@opulonjs/users/server'
import { Schema } from 'effect'
import { expect, test } from 'vitest'
import { contentLocales, definitions } from '../../cms/definitions.ts'
import { locale, useCmsHost } from './helpers.ts'

const entries = {
  label: 'Entries',
  fields: {
    name: fields.text({ label: 'Name' }),
    rank: fields.number({ label: 'Rank' }),
    code: fields.text({ label: 'Code', localized: false }),
    size: fields.select({
      label: 'Size',
      options: [
        { value: 'a', label: 'A' },
        { value: 'b', label: 'B' },
      ],
    }),
    mixed: fields.custom({ label: 'Mixed', widget: 'mixed', schema: Schema.Unknown }),
    note: fields.textarea({ label: 'Note', localized: false }),
    body: fields.richText({ label: 'Body', localized: false }),
    shown: fields.boolean({ label: 'Shown' }),
    image: fields.media({ label: 'Image' }),
    more: fields.link({ label: 'More' }),
    parent: fields.reference({ label: 'Parent', collection: 'entries' }),
    parts: fields.list({ label: 'Parts', item: { rank: fields.number({ label: 'Rank' }) } }),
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
        definitions: { ...definitions, collections: { ...definitions.collections, entries } },
      }),
    ],
    contentLocales,
  }),
)

const list = (collection: string, query: string) =>
  host.call<PublicItems>('GET', `/collections/${collection}?${query}`, { as: null })
const ids = async (collection: string, query: string) => {
  const { status, body } = await list(collection, query)
  expect(status).toBe(200)
  return body.rows.map((row) => row.id)
}
const publish = async (collection: string, data: Record<string, unknown>, locales = {}) => {
  const created = await host.call<Item>('POST', `/collections/${collection}/items`, {
    body: { locales, data },
  })
  expect(created.status).toBe(200)
  expect((await host.publishDraft(`/items/${created.body.id}`)).status).toBe(200)
  return created.body.id
}
const post = (date: string) =>
  publish('posts', { title: { en: date }, date }, { en: locale(`/news/${date}`) })

test('a list sorted by a date field keeps its order whatever the publish order, and after a re-publish', async () => {
  const march = await post('2024-03-09')
  const january = await post('2023-01-31')
  const december = await post('2024-12-01')

  const newestFirst = [december, march, january]
  expect(await ids('posts', 'sort=date:desc')).toEqual(newestFirst)
  expect(await ids('posts', 'sort=date:asc')).toEqual([...newestFirst].reverse())

  const fixed = {
    locales: { en: locale('/news/2023-01-31') },
    data: { title: { en: 'Typo fixed' }, date: '2023-01-31' },
  }
  await host.saveDraft(`/items/${january}`, fixed)
  expect((await host.publishDraft(`/items/${january}`)).status).toBe(200)
  expect(await ids('posts', 'sort=newest')).toEqual([january, december, march])
  expect(await ids('posts', 'sort=date:desc')).toEqual(newestFirst)

  await host.saveDraft(`/items/${january}`, {
    ...fixed,
    data: { ...fixed.data, date: '2025-01-01' },
  })
  expect(await ids('posts', 'sort=date:desc')).toEqual(newestFirst)
})

test('numbers sort by value, selects and texts by code point, and items without a value come last both ways', async () => {
  const entry = (data: Record<string, unknown>) => publish('entries', data)
  const nine = await entry({ rank: 9, code: 'a-1', size: 'b', mixed: 'x' })
  const none = await entry({ mixed: { nested: 1 } })
  const hundred = await entry({ rank: 100, code: 'B', size: 'a', mixed: 2 })
  const half = await entry({ rank: -0.5, code: 'a1', mixed: 10 })
  const sorted = (sort: string) => ids('entries', `sort=${sort}`)

  expect(await sorted('rank:asc')).toEqual([half, nine, hundred, none])
  expect(await sorted('rank:desc')).toEqual([hundred, nine, half, none])
  expect(await sorted('code:asc')).toEqual([hundred, nine, half, none])
  expect(await sorted('code:desc')).toEqual([half, nine, hundred, none])
  expect(await sorted('size:asc')).toEqual([hundred, nine, none, half])
  expect(await sorted('size:desc')).toEqual([nine, hundred, half, none])
  expect(await sorted('mixed:asc')).toEqual([hundred, half, nine, none])
  expect(await sorted('mixed:desc')).toEqual([half, hundred, nine, none])
})

test('items with the same value fall back to publish order, so pages neither repeat nor skip one', async () => {
  const same: Array<string> = []
  for (let i = 0; i < 5; i++)
    same.push(await publish('testimonials', { quote: { en: 'Q' }, author: 'Ann' }))
  await host.query(`update cms.document set published_at = '2024-01-01'
    where id in ('${same[1]}', '${same[2]}', '${same[3]}')`)
  const tied = same.slice(1, 4).sort()
  const ascending = [...tied, same[0]!, same[4]!]

  const paged = async (sort: string) => {
    const pages = [1, 2, 3].map((page) =>
      ids('testimonials', `sort=${sort}&perPage=2&page=${page}`),
    )
    return (await Promise.all(pages)).flat()
  }
  expect(await paged('author:asc')).toEqual(ascending)
  expect(await paged('author:desc')).toEqual([...ascending].reverse())
  expect(await paged('oldest')).toEqual(ascending)
  expect(await paged('newest')).toEqual([...ascending].reverse())
  expect(await ids('testimonials', '')).toEqual([...ascending].reverse())
})

test.each([
  ['an unknown field', 'nope:asc'],
  ['an inherited object key', 'constructor:asc'],
  ['a localized field', 'name:asc'],
  ['a textarea', 'note:asc'],
  ['a rich text field', 'body:asc'],
  ['a boolean', 'shown:asc'],
  ['a media field', 'image:asc'],
  ['a link', 'more:asc'],
  ['a reference', 'parent:asc'],
  ['a list', 'parts:asc'],
  ['a field of a list', 'parts.rank:asc'],
  ['a field without a direction', 'rank'],
  ['an unknown direction', 'rank:up'],
  ['an empty value', ''],
])('sorting by %s is refused, naming the parameter', async (_, sort) => {
  const { status, body } = await list('entries', `sort=${encodeURIComponent(sort)}`)
  expect(status).toBe(400)
  expect(body).toMatchObject({ _tag: 'CmsInvalid', message: expect.stringContaining('"sort"') })
})

test('the site client sorts by a field', async () => {
  const client = createCmsClient({ fetch: host.publicFetch, baseUrl: 'https://host.test/api/cms' })
  const { rows } = await client.collection('posts', { sort: 'date:asc' })
  expect(rows.map((row) => row.data['date'])).toEqual(['2023-01-31', '2024-03-09', '2024-12-01'])
})
