import type { Redirect, RedirectImportResult, ResolveResult } from '@opulonjs/cms/api'
import { beforeEach, expect, test } from 'vitest'
import { page, useCmsHost } from './helpers.ts'

const host = useCmsHost()
beforeEach(() => host.query('delete from cms.redirect'))

const create = (from: string, to: string, more: { locale?: string; status?: number } = {}) =>
  host.call<Redirect>('POST', '/redirects', {
    body: { locale: 'en', status: 301, from, to, ...more },
  })
const read = (path: string) =>
  host.call<ResolveResult>('GET', `/resolve?path=${encodeURIComponent(path)}`, { as: null })
const resolve = async (path: string) => (await read(path)).body
const targetOf = async (path: string) => {
  const answer = await resolve(path)
  return answer.kind === 'redirect' ? answer.to : answer.kind
}
const rules = async () =>
  (await host.call<{ rows: ReadonlyArray<Redirect> }>('GET', '/redirects')).body.rows.map(
    (r) => `${r.locale} ${r.from} -> ${r.to} ${r.status}${r.auto ? ' auto' : ''}`,
  )
const importCsv = (lines: ReadonlyArray<string>) =>
  host.call<RedirectImportResult>('POST', '/redirects/import', { body: { csv: lines.join('\n') } })
const looping = { status: 409, body: { reason: 'redirect_loop' } }

test('a prefix source redirects every path below it to one page', async () => {
  const made = await create('/testimonials/*', '/reviews')
  expect(made.status).toBe(200)
  expect(made.body).toMatchObject({ from: '/testimonials/*', to: '/reviews', status: 301 })

  const reviews = { kind: 'redirect', locale: 'en', to: '/reviews', status: 301 }
  expect(await resolve('/testimonials/jane')).toEqual(reviews)
  expect(await resolve('/testimonials/tag/visa')).toEqual(reviews)
  for (const outside of ['/testimonials', '/testimonials-old', '/testimonials-old/jane'])
    expect(await resolve(outside), outside).toEqual({ kind: 'not_found', locale: 'en' })
})

test('a prefix target receives the matched rest, with the status, query, locale and cache tags of any redirect', async () => {
  await create('/blog/*', '/news/*', { status: 302 })
  await create('/shop/*', '/store/*?ref=old')
  await create('/diario/*', '/notizie/*', { locale: 'it' })

  const moved = await read('/blog/a/b')
  expect(moved.body).toEqual({ kind: 'redirect', locale: 'en', to: '/news/a/b', status: 302 })
  expect(moved.headers.get('cache-tag')).toBe((await read('/nowhere')).headers.get('cache-tag'))
  expect(await targetOf('/shop/caf%C3%A9')).toBe('/store/café?ref=old')
  expect(await targetOf('/it/diario/uno')).toBe('/it/notizie/uno')
  expect(await targetOf('/diario/uno')).toBe('not_found')
})

test('the matched rest stays an on-site path within the length limit', async () => {
  await create('/old/*', '/*')
  await create('/blog/*', '/a-longer-prefix/*')

  expect(await targetOf('/old/page')).toBe('/page')
  for (const path of ['/old/%2Fevil.example', '/old/%5Cevil.example', '/old//evil.example'])
    expect(await targetOf(path), path).not.toMatch(/^\/[/\\]/)
  expect(await targetOf(`/blog/${'x'.repeat(1000)}`)).toBe(`/a-longer-prefix/${'x'.repeat(1000)}`)
  expect(await targetOf(`/blog/${'x'.repeat(1015)}`)).toBe('not_found')
})

test('published pages and exact redirects win over a prefix; the longer prefix wins', async () => {
  const published = (await host.create(page({ en: '/guide/live' }))).body
  await host.publish(published.id)
  await create('/guide/*', '/help')
  await create('/guide/visa/*', '/visas/*')
  await create('/guide/visa/exact', '/one')

  expect(await resolve('/guide/live')).toMatchObject({ kind: 'page', id: published.id })
  expect(await targetOf('/guide/visa/exact')).toBe('/one')
  expect(await targetOf('/guide/visa/exact/more')).toBe('/visas/exact/more')
  expect(await targetOf('/guide/visa')).toBe('/help')
  expect(await targetOf('/guide/other')).toBe('/help')
})

test('a stored literal source ending in a star keeps matching only itself', async () => {
  await host.query(
    `insert into cms.redirect (id, locale, from_path, to_path, status)
      values (gen_random_uuid(), 'en', '/legacy/*', '/kept', 301)`,
  )
  expect(await targetOf('/legacy/*')).toBe('/kept')
  expect(await targetOf('/legacy/page')).toBe('not_found')
})

test('a redirect of the home page is not a prefix of the whole site', async () => {
  await create('/', '/welcome')
  expect(await targetOf('/')).toBe('/welcome')
  expect(await targetOf('/anything')).toBe('not_found')
})

test('a star anywhere but as the whole last part is refused', async () => {
  for (const [from, to] of [
    ['/*', '/x'],
    ['/en/*', '/x'],
    ['/a*', '/x'],
    ['/a/*/b', '/x'],
    ['/a/**', '/x'],
    ['/a/*', '/b*'],
    ['/a/*', '/b/*/c'],
    ['/a', '/b/*'],
  ] as const) {
    const refused = await create(from, to)
    expect(refused.status, `${from} ${to}`).toBe(400)
    expect(refused.body, `${from} ${to}`).toMatchObject({
      message: expect.stringContaining('the whole last part'),
    })
  }
  expect((await create('/a', '/search?q=*')).status).toBe(200)
})

test('prefix redirects are edited, audited, deleted and never repeated like any other', async () => {
  const made = (await create('/blog/*', '/news/*')).body
  expect(await create('/blog/*/', '/elsewhere')).toMatchObject({
    status: 409,
    body: { reason: 'redirect_taken', message: expect.stringContaining('"/blog/*"') },
  })

  const edited = await host.call<Redirect>('PUT', `/redirects/${made.id}`, {
    body: { locale: 'en', from: '/journal/*', to: '/news', status: 302 },
  })
  expect(edited.body).toMatchObject({ id: made.id, from: '/journal/*', to: '/news' })
  expect(await targetOf('/blog/a')).toBe('not_found')
  expect(await targetOf('/journal/a')).toBe('/news')

  await host.call('DELETE', `/redirects/${made.id}`)
  expect(await targetOf('/journal/a')).toBe('not_found')
  const events = await host.query<{ subject_label: string; changes: unknown }>(
    `select subject_label, changes from core.audit_event where subject_id = '${made.id}' order by id`,
  )
  expect(events.map((e) => e.subject_label)).toEqual(['/blog/*', '/blog/*', '/journal/*'])
  expect(JSON.stringify(events[1]?.changes)).toContain('/journal/*')
})

test('a CSV import takes prefix rows and reports refused ones by row', async () => {
  await create('/kept/*', '/first')
  const { body } = await importCsv([
    'from,to,status',
    '/testimonials/*,/reviews,',
    '/blog/*,/news/*,302',
    '/kept/*,/second,',
    '/a/*/b,/x,',
    '/loop/*,/loop/new,',
  ])
  expect(body).toEqual({
    created: 2,
    skipped: 1,
    errors: [
      { row: 5, message: expect.stringContaining('the whole last part') },
      { row: 6, message: expect.stringContaining('loop') },
    ],
  })
  expect(await rules()).toEqual([
    'en /blog/* -> /news/* 302',
    'en /kept/* -> /first 301',
    'en /testimonials/* -> /reviews 301',
  ])
})

test('a prefix redirect whose target lies under its own prefix is refused as a loop', async () => {
  for (const to of ['/blog/all', '/blog/*', '/blog/new/*', `/blog/${'x'.repeat(200)}/*`])
    expect(await create('/blog/*', to), to).toMatchObject(looping)
  expect((await create('/blog/*', '/blog')).status).toBe(200)
  expect((await create('/news/tag/*', '/news/*')).status).toBe(200)
  expect((await create('/news/topic/*', '/news/*')).status).toBe(200)
  expect(await targetOf('/news/tag/tag/a')).toBe('/news/tag/a')
})

test('redirects that would loop through a prefix are refused, whichever is written last', async () => {
  const loops: ReadonlyArray<ReadonlyArray<readonly [string, string]>> = [
    [
      ['/a/*', '/b/*'],
      ['/b/*', '/a/*'],
    ],
    [
      ['/a/*', '/home'],
      ['/home', '/a/x'],
    ],
    [
      ['/a/*', '/b/*'],
      ['/b/q', '/a/q'],
    ],
    [
      ['/b/*', '/a/*'],
      ['/a/c/*', '/b/c/c/*'],
    ],
  ]
  for (const set of loops)
    for (const [first, last] of [set, set.toReversed()]) {
      await host.query('delete from cms.redirect')
      expect((await create(...first!)).status, `${first}`).toBe(200)
      expect(await create(...last!), `${first} then ${last}`).toMatchObject(looping)
    }
})

const crossingTrees = [
  ['/catalog/*', '/archive/*'],
  ['/catalog/eu/*', '/eu-store/*'],
  ['/archive/eu/basic', '/catalog/eu/premium'],
] as const

test('rules that only cross where a longer prefix or an exact redirect wins are not a loop', async () => {
  for (const [from, to] of crossingTrees) expect((await create(from, to)).status, from).toBe(200)
  expect((await create('/eu-store/premium', '/catalog/eu/basic')).status).toBe(200)
  expect(await targetOf('/eu-store/premium')).toBe('/catalog/eu/basic')
  expect(await targetOf('/catalog/eu/basic')).toBe('/eu-store/basic')
  expect(await targetOf('/eu-store/basic')).toBe('not_found')
})

test('a page is published under a prefix unless the rules really loop', async () => {
  for (const [from, to] of crossingTrees) await create(from, to)
  await create('/blog/*', '/latest')
  for (const [before, after] of [
    ['/eu-store/premium', '/catalog/eu/basic'],
    ['/latest', '/blog/latest'],
  ] as const) {
    const { id } = (await host.create(page({ en: before }))).body
    await host.publish(id)
    await host.save(id, page({ en: after }))
    expect((await host.publish(id)).status, after).toBe(200)
    expect(await targetOf(before)).toBe(after)
    expect(await resolve(after)).toMatchObject({ kind: 'page', id })
  }
})

test('a loop through the default locale prefix, which resolve drops, is refused', async () => {
  const set: ReadonlyArray<readonly [string, string]> = [
    ['/legacy/*', '/*'],
    ['/blog/*', '/legacy/en/blog/*'],
  ]
  for (const [first, last] of [set, set.toReversed()]) {
    await host.query('delete from cms.redirect')
    expect((await create(...first!)).status, `${first}`).toBe(200)
    expect(await create(...last!), `${last}`).toMatchObject(looping)
  }
})

test('a target under its own prefix is refused even where another rule or a page answers there', async () => {
  const { id } = (await host.create(page({ en: '/journal/all' }))).body
  await host.publish(id)
  await create('/journal/exact', '/elsewhere')
  for (const to of ['/journal/all', '/journal/exact'])
    expect(await create('/journal/*', to), to).toMatchObject(looping)
})

test('a rename adds an exact redirect and leaves prefix redirects as written', async () => {
  const created = (await host.create(page({ en: '/reviews' }))).body
  await host.publish(created.id)
  await create('/testimonials/*', '/reviews')
  await host.save(created.id, page({ en: '/stories' }))
  await host.publish(created.id)
  expect(await rules()).toEqual([
    'en /reviews -> /stories 301 auto',
    'en /testimonials/* -> /reviews 301',
  ])
})
