import type { Item, ItemSummary } from '@opulonjs/cms/api'
import { beforeAll, expect, test } from 'vitest'
import { locale, useCmsHost } from './helpers.ts'

const host = useCmsHost()
const seo = { title: '', description: '', image: null, noindex: true }
let news: string
let law: string
const posts: Record<string, string> = {}
beforeAll(async () => {
  const category = async (name: string) =>
    (
      await host.call<Item>('POST', '/collections/categories/items', {
        body: { locales: {}, data: { name: { en: name } } },
      })
    ).body.id
  news = await category('News')
  law = await category('Law')
  for (const [title, locales, data] of [
    ['Filter A', { en: locale('/a', { seo }) }, { categories: [news], kind: 'news' }],
    [
      'Filter B',
      { en: locale('/b'), it: locale('/b', { seo }) },
      { categories: [law, news], kind: 'guide' },
    ],
    [
      'Filter C',
      { en: locale('/c'), it: locale('/c', { available: false, seo }) },
      { categories: [law] },
    ],
    ['Filter D', { it: locale('/d', { seo }) }, { kind: 'news' }],
    ['Filter E', {}, {}],
  ] as const) {
    const result = await host.call<Item>('POST', '/collections/posts/items', {
      body: { locales, data: { title: { en: title, it: title }, ...data } },
    })
    expect(result.status).toBe(200)
    posts[title] = result.body.id
  }
  for (const title of ['Filter A', 'Filter B', 'Filter C'])
    expect((await host.publishDraft(`/items/${posts[title]}`)).status).toBe(200)
  const { draft } = (await host.call<Item>('GET', `/items/${posts['Filter B']}`)).body
  const changed = { ...draft, data: { ...draft.data, date: '2026-12-01' } }
  expect((await host.saveDraft(`/items/${posts['Filter B']}`, changed)).status).toBe(200)
})

const titles = async (query: URLSearchParams) => {
  query.set('sort', 'title')
  query.set('direction', 'asc')
  const result = await host.call<{ rows: ItemSummary[]; total: number }>(
    'GET',
    `/collections/posts/items?${query}`,
  )
  expect(result.status).toBe(200)
  return { total: result.body.total, titles: result.body.rows.map((row) => row.title) }
}

test('a reference filter lists the items whose draft holds the referenced item', async () => {
  expect(await titles(new URLSearchParams({ filter: `categories:${news}` }))).toEqual({
    total: 2,
    titles: ['Filter A', 'Filter B'],
  })
  expect(await titles(new URLSearchParams({ filter: `categories:${law}` }))).toEqual({
    total: 2,
    titles: ['Filter B', 'Filter C'],
  })
})

test('a select filter lists the items holding the option', async () => {
  expect(await titles(new URLSearchParams({ filter: 'kind:news' }))).toEqual({
    total: 2,
    titles: ['Filter A', 'Filter D'],
  })
})

test('filters combine with each other, search and paging', async () => {
  expect(
    await titles(
      new URLSearchParams([
        ['filter', `categories:${news}`],
        ['filter', 'kind:guide'],
      ]),
    ),
  ).toEqual({ total: 1, titles: ['Filter B'] })
  expect(
    await titles(new URLSearchParams({ filter: `categories:${law}`, search: 'filter c' })),
  ).toEqual({ total: 1, titles: ['Filter C'] })
  expect(
    await titles(new URLSearchParams({ filter: `categories:${law}`, perPage: '1', page: '2' })),
  ).toEqual({ total: 2, titles: ['Filter C'] })
})

test.each([
  ['draft', ['Filter D', 'Filter E']],
  ['published', ['Filter A', 'Filter C']],
  ['changed', ['Filter B']],
])('status=%s lists the items in that status', async (status, expected) => {
  expect(await titles(new URLSearchParams({ status }))).toEqual({
    total: expected.length,
    titles: expected,
  })
})

test('noindex lists the items hidden from search engines in a language they are available in', async () => {
  expect(await titles(new URLSearchParams({ noindex: 'true' }))).toEqual({
    total: 3,
    titles: ['Filter A', 'Filter B', 'Filter D'],
  })
  expect(await titles(new URLSearchParams({ noindex: 'false' }))).toEqual({
    total: 2,
    titles: ['Filter C', 'Filter E'],
  })
})

test('status and noindex combine with each other, the language filter, search and paging', async () => {
  expect(
    await titles(new URLSearchParams({ status: 'published', noindex: 'true', search: 'filter' })),
  ).toEqual({ total: 1, titles: ['Filter A'] })
  expect(await titles(new URLSearchParams({ noindex: 'true', availableIn: 'it' }))).toEqual({
    total: 2,
    titles: ['Filter B', 'Filter D'],
  })
  expect(await titles(new URLSearchParams({ noindex: 'true', search: 'filter b' }))).toEqual({
    total: 1,
    titles: ['Filter B'],
  })
  expect(await titles(new URLSearchParams({ noindex: 'true', perPage: '2', page: '2' }))).toEqual({
    total: 3,
    titles: ['Filter D'],
  })
})

test.each(['status=archived', 'noindex=yes'])('%s is refused', async (query) => {
  expect((await host.call('GET', `/collections/posts/items?${query}`)).status).toBe(400)
})

test('a filter on a field the collection does not name is refused', async () => {
  for (const filter of ['title:Filter A', 'cover:x', 'unknown:x']) {
    const result = await host.call(
      'GET',
      `/collections/posts/items?${new URLSearchParams({ filter })}`,
    )
    expect(result.status).toBe(400)
    expect(result.body).toMatchObject({ _tag: 'CmsInvalid' })
  }
  expect(
    (await host.call('GET', `/collections/categories/items?filter=categories:${news}`)).status,
  ).toBe(400)
})

test.each(['categories', 'categories:', ':news'])(
  'a malformed filter %s is refused',
  async (filter) => {
    expect(
      (await host.call('GET', `/collections/posts/items?${new URLSearchParams({ filter })}`))
        .status,
    ).toBe(400)
  },
)
