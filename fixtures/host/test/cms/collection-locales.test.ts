import { fields, type ItemDocument, type PublicItems } from '@opulonjs/cms/api'
import { cms } from '@opulonjs/cms/server'
import { createCmsClient } from '@opulonjs/cms/site'
import { composeServer, core } from '@opulonjs/core'
import { emails } from '@opulonjs/emails/server'
import { media } from '@opulonjs/media/server'
import { users } from '@opulonjs/users/server'
import { beforeAll, expect, test } from 'vitest'
import { contentLocales, definitions } from '../../cms/definitions.ts'
import { files } from '../media/helpers.ts'
import { locale, page, useCmsHost } from './helpers.ts'

const people = {
  label: 'People',
  routed: true,
  fields: { photo: fields.media({ label: 'Photo' }), office: fields.link({ label: 'Office' }) },
}

const host = useCmsHost(
  composeServer({
    modules: [
      core(),
      emails({ from: 'Test <noreply@example.test>', brand: { name: 'Test' } }),
      users(),
      media({ widths: [320] }),
      cms({
        definitions: { ...definitions, collections: { ...definitions.collections, people } },
      }),
    ],
    contentLocales,
  }),
)

const read = <Body = PublicItems>(path: string) =>
  host.call<Body>('GET', `/collections/${path}`, { as: null })
const withheld = (path = '') => locale(path, { available: false })
const publish = async (collection: string, draft: ItemDocument) => {
  const created = await host.call<{ id: string }>('POST', `/collections/${collection}/items`, {
    body: draft,
  })
  expect(created.status).toBe(200)
  expect((await host.publishDraft(`/items/${created.body.id}`)).status).toBe(200)
  return created.body.id
}
const ids = (body: PublicItems) => body.rows.map((row) => row.id)

let news: string
let both: string
let englishOnly: string
let italianOnly: string

beforeAll(async () => {
  news = await publish('categories', { locales: {}, data: { name: { en: 'News' } } })
  both = await publish('posts', {
    locales: { en: locale('/people/ann'), it: locale('/persone/anna') },
    data: { title: { en: 'Ann', it: 'Anna' }, categories: [news], date: '2026-02-01' },
  })
  englishOnly = await publish('posts', {
    locales: { en: locale('/people/bob'), it: withheld('/persone/bozza') },
    data: { title: { en: 'Bob', it: 'Bozza' }, categories: [news], date: '2026-03-01' },
  })
  italianOnly = await publish('posts', {
    locales: { en: withheld('/people/draft'), it: locale('/persone/carla') },
    data: { title: { en: 'Withheld', it: 'Carla' }, date: '2026-01-01' },
  })
  await publish('posts', {
    locales: { en: withheld('/people/nobody'), it: withheld('/persone/nessuno') },
    data: { title: { en: 'Offered nowhere' }, categories: [news], date: '2026-04-01' },
  })
})

test('locales=all lists the items any content locale offers, each with its path in every one', async () => {
  const { status, body } = await read('posts?locale=it&locales=all&sort=oldest')
  expect(status).toBe(200)
  expect(body).toMatchObject({ total: 3, page: 1, perPage: 20 })
  expect(body.rows).toEqual([
    {
      id: both,
      collection: 'posts',
      path: '/it/persone/anna',
      alternates: [
        { locale: 'en', path: '/people/ann' },
        { locale: 'it', path: '/it/persone/anna' },
      ],
      data: { title: 'Anna', categories: [news], date: '2026-02-01' },
      publishedAt: expect.any(String),
    },
    {
      id: englishOnly,
      collection: 'posts',
      path: null,
      alternates: [{ locale: 'en', path: '/people/bob' }],
      data: { title: 'Bob', categories: [news], date: '2026-03-01' },
      publishedAt: expect.any(String),
    },
    {
      id: italianOnly,
      collection: 'posts',
      path: '/it/persone/carla',
      alternates: [{ locale: 'it', path: '/it/persone/carla' }],
      data: { title: 'Carla', date: '2026-01-01' },
      publishedAt: expect.any(String),
    },
  ])
})

test('an item the default locale does not offer carries the first offering locale, not the withheld text', async () => {
  const { body } = await read(`posts?locales=all&ids=${italianOnly}`)
  expect(body.rows).toMatchObject([
    {
      path: null,
      alternates: [{ locale: 'it', path: '/it/persone/carla' }],
      data: { title: 'Carla' },
    },
  ])
})

test('an item the locale does not offer has the data the list in its fallback locale answers', async () => {
  const id = await publish('posts', {
    locales: { en: withheld(), it: locale('/persone/dora') },
    data: { title: { en: 'Withheld', it: 'Dora' }, body: { en: '<p>Only English</p>' } },
  })
  const data = async (query: string) => (await read(`posts?${query}`)).body.rows.map((r) => r.data)
  const italian = await data(`locale=it&ids=${id}`)
  expect(italian).toEqual([{ title: 'Dora', body: '<p>Only English</p>' }])
  expect(await data(`locale=en&locales=all&ids=${id}`)).toEqual(italian)
  expect(await data(`locale=it&locales=all&ids=${englishOnly}`)).toEqual(
    await data(`locale=en&ids=${englishOnly}`),
  )
  await host.call('POST', `/items/${id}/unpublish`)
})

test('a fallback row has its media and links in its own locale, and the answer their cache tags', async () => {
  const photo = await host.upload(files.png(800, 600), 'ann.png', {
    en: 'Portrait',
    it: 'Ritratto',
  })
  const office = (await host.create(page({ en: '/office', it: '/ufficio' }))).body.id
  expect((await host.publish(office)).status).toBe(200)
  const english = await publish('people', {
    locales: { en: locale('/team/ann') },
    data: { photo, office: { type: 'page', id: office } },
  })
  const italian = await publish('people', { locales: { it: locale('/squadra/ugo') }, data: {} })

  const { headers, body } = await read('people?locale=it&locales=all')
  expect(ids(body)).toEqual([italian, english])
  expect(body.rows[1]?.data).toMatchObject({
    photo: { id: photo, alt: 'Portrait' },
    office: { href: '/office' },
  })
  expect(headers.get('cache-tag')?.split(',')).toEqual(
    expect.arrayContaining([`cms:page:${office}`, `media:${photo}`]),
  )
})

test('without the option a list holds only what the locale offers, with no alternates', async () => {
  const { body } = await read('posts?locale=it&sort=oldest')
  expect(body.total).toBe(2)
  expect(ids(body)).toEqual([both, italianOnly])
  for (const row of body.rows)
    expect(Object.keys(row)).toEqual(['id', 'collection', 'path', 'data', 'publishedAt'])
  expect((await read('posts?locales=it')).status).toBe(400)
})

test('sort, ref, ids and paging work across locales, and total counts what the pages list', async () => {
  const byDate = await read('posts?locale=it&locales=all&sort=date:asc')
  expect(ids(byDate.body)).toEqual([italianOnly, both, englishOnly])
  const second = await read('posts?locale=it&locales=all&sort=date:asc&perPage=2&page=2')
  expect(second.body).toMatchObject({ total: 3, page: 2, perPage: 2 })
  expect(ids(second.body)).toEqual([englishOnly])
  const inNews = await read(`posts?locale=it&locales=all&sort=oldest&ref=${news}`)
  expect(inNews.body.total).toBe(2)
  expect(ids(inNews.body)).toEqual([both, englishOnly])
  const picked = await read(`posts?locale=it&locales=all&ids=${englishOnly}`)
  expect(picked.body.total).toBe(1)
  expect(ids(picked.body)).toEqual([englishOnly])
})

test('a collection that is not routed names the offering locales with a null path', async () => {
  const english = await publish('categories', {
    locales: { it: withheld() },
    data: { name: { en: 'English', it: 'Nascosto' } },
  })
  const nowhere = await publish('categories', {
    locales: { en: withheld(), it: withheld() },
    data: { name: { en: 'Nowhere' } },
  })
  const { body } = await read(
    `categories?locale=it&locales=all&sort=oldest&ids=${news},${english},${nowhere}`,
  )
  expect(body.total).toBe(2)
  expect(body.rows).toMatchObject([
    {
      id: news,
      path: null,
      alternates: [
        { locale: 'en', path: null },
        { locale: 'it', path: null },
      ],
    },
    {
      id: english,
      path: null,
      alternates: [{ locale: 'en', path: null }],
      data: { name: 'English' },
    },
  ])
})

test('the site client finds an item by the slug of either locale in one request', async () => {
  const cms = createCmsClient({ fetch: host.publicFetch, baseUrl: 'https://host.test/api/cms' })
  const { rows } = await cms.collection('posts', { locale: 'it', locales: 'all' })
  const bySlug = (slug: string) =>
    rows.find((row) => row.alternates?.some((a) => a.path?.endsWith(`/${slug}`)))?.id
  expect(bySlug('ann')).toBe(both)
  expect(bySlug('anna')).toBe(both)
  expect(bySlug('bob')).toBe(englishOnly)
  expect(bySlug('bozza')).toBeUndefined()
})

test('switching a locale off or changing a path purges the answer by its collection tag', async () => {
  const id = await publish('posts', {
    locales: { en: locale('/people/dan'), it: locale('/persone/dan') },
    data: { title: { en: 'Dan' } },
  })
  const listed = () => read(`posts?locale=it&locales=all&ids=${id}`)
  const first = await listed()
  expect(first.headers.get('cache-tag')?.split(',')).toContain('cms:collection:posts')

  const before = host.purged.length
  await host.saveDraft(`/items/${id}`, {
    locales: { en: locale('/people/daniel'), it: withheld('/persone/dan') },
    data: { title: { en: 'Dan' } },
  })
  expect((await host.publishDraft(`/items/${id}`)).status).toBe(200)
  expect(host.purged.slice(before).flat()).toContain('cms:collection:posts')
  expect((await listed()).body.rows).toMatchObject([
    { path: null, alternates: [{ locale: 'en', path: '/people/daniel' }] },
  ])
})
