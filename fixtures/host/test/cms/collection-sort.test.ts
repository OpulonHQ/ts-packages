import { fields, type Item, type PublicItems } from '@opulonjs/cms/api'
import { cms } from '@opulonjs/cms/server'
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
