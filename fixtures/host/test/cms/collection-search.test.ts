import { fields, type ItemDocument, type PublicItems } from '@opulonjs/cms/api'
import { cms } from '@opulonjs/cms/server'
import { createCmsClient } from '@opulonjs/cms/site'
import { composeServer, core } from '@opulonjs/core'
import { emails } from '@opulonjs/emails/server'
import { media } from '@opulonjs/media/server'
import { users } from '@opulonjs/users/server'
import { beforeAll, expect, test } from 'vitest'
import { contentLocales, definitions } from '../../cms/definitions.ts'
import { locale, useCmsHost } from './helpers.ts'

const notes = {
  label: 'Notes',
  fields: {
    heading: fields.text({ label: 'Heading' }),
    body: fields.richText({ label: 'Body' }),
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
        definitions: { ...definitions, collections: { ...definitions.collections, notes } },
      }),
    ],
    contentLocales,
  }),
)

const read = (query: string, collection = 'posts') =>
  host.call<PublicItems>('GET', `/collections/${collection}?${query}`, { as: null })
const search = async (text: string, query = '', collection = 'posts') => {
  const { status, body } = await read(`search=${encodeURIComponent(text)}${query}`, collection)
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

test('a word repeated in another case counts once, in the order and in the word limit', async () => {
  const orchard = await publish(
    { locales: {}, data: { heading: { en: 'Orchard' }, body: { en: '<p>Pruning guide</p>' } } },
    'notes',
  )
  const guide = await publish(
    { locales: {}, data: { heading: { en: 'Pruning guide' }, body: { en: '<p>Orchard</p>' } } },
    'notes',
  )
  const once = await search('orchard pruning guide', '', 'notes')
  expect(once).toEqual([guide, orchard])
  expect(await search('orchard ORCHARD Orchard pruning guide', '', 'notes')).toEqual(once)
  const spellings = Array.from({ length: 11 }, (_, i) => `${'O'.repeat(i)}${'o'.repeat(11 - i)}`)
  expect(await search(spellings.join(' '), '', 'notes')).toEqual([])
})

test('a title in capitals is found by the same capitals, whatever the alphabet', async () => {
  for (const heading of ['ΚΟΣΜΟΣ', 'İstanbul', 'ČERSTVÉ']) {
    const id = await publish({ locales: {}, data: { heading: { en: heading } } }, 'notes')
    expect(await search(heading, '', 'notes'), heading).toEqual([id])
  }
})

test('an item without a title comes after one with the term in its title', async () => {
  const titled = await publish({ locales: {}, data: { heading: { en: 'Parking' } } }, 'notes')
  const untitled = await publish(
    { locales: {}, data: { body: { en: '<p>Parking is free.</p>' } } },
    'notes',
  )
  expect(await search('parking', '', 'notes')).toEqual([titled, untitled])
})

test('a term is found in the text a reader sees, in any case and inside a word', async () => {
  const id = await post('text', {
    title: { en: 'Úprava 100% ceny' },
    body: {
      en: '<h2 id="anchor">Kapitola</h2><p>Smith &amp; Sons &lt;ltd&gt; say &amp;copy; <strong>water</strong>proof</p><ul><li>first</li><li>second</li></ul><p><a href="https://target.example/hidden">offer</a></p>',
    },
    faq: [
      {
        id: crypto.randomUUID(),
        data: { question: { en: 'Unsearched' }, answer: { en: '<p>Answered <em>below</em></p>' } },
      },
    ],
  })
  const hits = [
    'úPRAVA',
    '100%',
    'pito',
    '&',
    '<ltd>',
    '&copy;',
    'WaterProof',
    'answered',
    ' first\tsecond ',
  ]
  for (const text of hits) expect(await search(text, `&ids=${id}`), text).toEqual([id])
  const misses = [
    '1%0',
    'cen_',
    'strong',
    'href',
    'target.example',
    'anchor',
    '&amp;',
    'kapitolasmith',
    'firstsecond',
    'capitola',
    'unsearched',
  ]
  for (const text of misses) expect(await search(text, `&ids=${id}`), text).toEqual([])
})

test('a search reads the requested locale, and the default one where a field has no value there', async () => {
  const id = await post('garden', {
    title: { en: 'Garden', it: 'Giardino' },
    body: { en: '<p>Watering in summer</p>' },
  })
  expect(await search('giardino watering', '&locale=it')).toEqual([id])
  expect(await search('garden', '&locale=it')).toEqual([])
  expect(await search('garden')).toEqual([id])
  expect(await search('giardino')).toEqual([])
})

test('across locales a row is searched in the locale whose data it carries', async () => {
  const withheld = (path: string) => locale(path, { available: false })
  const title = { en: 'Harbour', it: 'Porto' }
  const english = await publish({
    locales: { en: locale('/harbour'), it: withheld('/porto') },
    data: { title },
  })
  const italian = await publish({
    locales: { en: withheld('/harbour-2'), it: locale('/porto-2') },
    data: { title },
  })
  expect(await search('harbour', '&locale=it&locales=all')).toEqual([english])
  expect(await search('porto', '&locale=it&locales=all')).toEqual([italian])
  expect(await search('porto', '&locale=en&locales=all')).toEqual([italian])
  expect(await search('harbour', '&locale=it')).toEqual([])

  const heading = { en: 'Harbour', it: 'Porto' }
  const unrouted = await publish({ locales: { it: withheld('') }, data: { heading } }, 'notes')
  expect(await search('harbour', '&locale=it&locales=all', 'notes')).toEqual([unrouted])
  expect(await search('porto', '&locale=it&locales=all', 'notes')).toEqual([])
})

test('sort, ref, ids and paging apply to the found items, and total counts them all', async () => {
  const query = 'search=lease%20contract'
  expect(await search('lease', `&ids=${inBody},${inBoth}`)).toEqual([inBoth, inBody])
  expect(await search('contract', '&sort=date:asc')).toEqual([inTitle, inBoth, inBody])
  expect(await search('contract', '&sort=date:desc')).toEqual([inTitle, inBody, inBoth])
  const second = await read(`${query}&perPage=2&page=2`)
  expect(second.body).toMatchObject({ total: 3, page: 2, perPage: 2, rows: [{ id: inBody }] })

  const category = await publish({ locales: {}, data: { name: { en: 'Law' } } }, 'categories')
  const filed = await post('filed', { title: { en: 'Lease law' }, categories: [category] })
  expect(await search('lease', `&ref=${category}`)).toEqual([filed])
})

test('a blank search, one over 200 characters and one over 10 words are refused', async () => {
  const words = Array.from({ length: 11 }, (_, i) => `w${i}`)
  for (const text of ['', ' \t', '\0', 'x'.repeat(201), words.join(' ')]) {
    const { status, body } = await read(`search=${encodeURIComponent(text)}`)
    expect(status, text).toBe(400)
    expect(body, text).toMatchObject({ _tag: 'CmsInvalid' })
  }
  expect(await search('x'.repeat(200))).toEqual([])
  expect(await search(words.slice(1).join(' '))).toEqual([])
})

test('a publish that makes an item match purges the cached search through the site client', async () => {
  const client = createCmsClient({ fetch: host.publicFetch, baseUrl: 'https://host.test/api/cms' })
  const found = async () =>
    (await client.collection('posts', { search: 'tax & duty', perPage: 5 })).rows.map((r) => r.id)
  const id = await post('tax', { title: { en: 'Fees' } })
  expect(await found()).toEqual([])
  const empty = await read('search=tax%20duty')
  const plain = await read('perPage=1')
  expect(empty.headers.get('cache-control')).toBe(plain.headers.get('cache-control'))
  expect(empty.headers.get('cache-tag')?.split(',')).toEqual(['cms', 'cms:collection:posts'])

  const before = host.purged.length
  await host.saveDraft(`/items/${id}`, {
    locales: { en: locale('/tax'), it: locale('/tax') },
    data: { title: { en: 'Tax & duty' } },
  })
  expect(await found()).toEqual([])
  expect((await host.publishDraft(`/items/${id}`)).status).toBe(200)
  expect(host.purged.slice(before).flat()).toContain('cms:collection:posts')
  expect(await found()).toEqual([id])
})
