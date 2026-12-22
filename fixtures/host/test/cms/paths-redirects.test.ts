import type { Item, Redirect, RedirectImportResult, ResolveResult } from '@opulonjs/cms/api'
import { beforeEach, expect, test } from 'vitest'
import { locale, page, useCmsHost } from './helpers.ts'

const host = useCmsHost()
// Tests share one database; each starts without redirects.
beforeEach(() => host.query('delete from cms.redirect'))

const list = async () =>
  (await host.call<{ rows: ReadonlyArray<Redirect> }>('GET', '/redirects')).body.rows
const rules = async () =>
  (await list())
    .map((r) => `${r.locale} ${r.from} -> ${r.to} ${r.status}${r.auto ? ' auto' : ''}`)
    .sort()
const create = (body: { locale?: string; from: string; to: string; status?: number }) =>
  host.call<Redirect>('POST', '/redirects', { body: { locale: 'en', status: 301, ...body } })
const importCsv = (csv: string) =>
  host.call<RedirectImportResult>('POST', '/redirects/import', { body: { csv } })

test('a path change on publish redirects the old path; chains collapse onto the newest path', async () => {
  const created = (await host.create(page({ en: '/team', it: '/squadra' }))).body
  await host.publish(created.id)
  expect(await rules()).toEqual([])

  // Only the en path changes: only en gets a redirect.
  await host.save(created.id, page({ en: '/people', it: '/squadra' }))
  expect(await rules()).toEqual([]) // drafts never redirect
  await host.publish(created.id)
  expect(await rules()).toEqual(['en /team -> /people 301 auto'])

  await host.save(created.id, page({ en: '/our-people', it: '/squadra' }))
  await host.publish(created.id)
  expect(await rules()).toEqual([
    'en /people -> /our-people 301 auto',
    'en /team -> /our-people 301 auto',
  ])

  // Moving back onto a redirected path: the page takes the path over, no loop is left behind.
  await host.save(created.id, page({ en: '/team', it: '/squadra' }))
  await host.publish(created.id)
  expect(await rules()).toEqual([
    'en /our-people -> /team 301 auto',
    'en /people -> /team 301 auto',
  ])

  const actions = await host.query<{ action: string; context: unknown }>(
    `select action, context from core.audit_event where action like 'cms.redirect.%' order by id`,
  )
  expect(actions.map((a) => a.action)).toEqual([
    'cms.redirect.created',
    'cms.redirect.created',
    'cms.redirect.deleted',
    'cms.redirect.created',
  ])
  expect(actions[0]?.context).toEqual({ documentId: created.id })
})

test('editors create, edit and delete redirects; each write is audited', async () => {
  const made = await create({ from: '/old-shop/', to: '/shop', status: 302 })
  expect(made.status).toBe(200)
  // Trailing slashes are dropped, so `/old-shop/` and `/old-shop` are one path.
  expect(made.body).toMatchObject({ locale: 'en', from: '/old-shop', to: '/shop', status: 302 })
  expect(made.body.auto).toBe(false)

  const edited = await host.call<Redirect>('PUT', `/redirects/${made.body.id}`, {
    body: { locale: 'it', from: '/old-shop', to: '/negozio', status: 301 },
  })
  expect(edited.body).toMatchObject({ id: made.body.id, locale: 'it', to: '/negozio', status: 301 })

  expect((await host.call('DELETE', `/redirects/${made.body.id}`)).status).toBe(204)
  expect(await list()).toEqual([])

  const events = await host.query<{ action: string; subject_label: string }>(
    `select action, subject_label from core.audit_event where subject_id = '${made.body.id}' order by id`,
  )
  expect(events).toEqual([
    { action: 'cms.redirect.created', subject_label: '/old-shop' },
    { action: 'cms.redirect.updated', subject_label: '/old-shop' },
    { action: 'cms.redirect.deleted', subject_label: '/old-shop' },
  ])
})

test('redirects never chain, loop, shadow a published page or repeat a path', async () => {
  const published = (await host.create(page({ en: '/contact' }))).body
  await host.publish(published.id)

  expect((await create({ from: '/a', to: '/b' })).status).toBe(200)
  // b -> c makes a -> b a chain: a is pointed at c directly.
  expect((await create({ from: '/b', to: '/c' })).status).toBe(200)
  expect(await rules()).toEqual(['en /a -> /c 301', 'en /b -> /c 301'])

  const loop = await create({ from: '/c', to: '/a' })
  expect(loop.status).toBe(409)
  expect(loop.body).toMatchObject({ reason: 'redirect_loop' })
  expect((await create({ from: '/x', to: '/x' })).body).toMatchObject({ reason: 'redirect_loop' })
  expect((await create({ from: '/a', to: '/d' })).body).toMatchObject({ reason: 'redirect_taken' })
  expect((await create({ from: '/contact', to: '/d' })).body).toMatchObject({
    reason: 'path_taken',
  })
  // The same path in another locale is a different path.
  expect((await create({ locale: 'it', from: '/contact', to: '/contatti' })).status).toBe(200)

  for (const bad of [
    { from: 'no-slash', to: '/x' },
    { from: '/x?y=1', to: '/z' },
    { from: '/x', to: 'https://elsewhere.test/' },
    { from: `/${'a'.repeat(1100)}`, to: '/z' },
    { from: '/x', to: '/z', locale: 'de' },
    { from: '/x', to: '/z', status: 307 },
  ])
    expect((await create(bad)).status).toBe(400)
})

test('CSV import validates each row and reports created, skipped and errors', async () => {
  await create({ from: '/existing', to: '/somewhere' })
  const published = (await host.create(page({ en: '/live' }))).body
  await host.publish(published.id)

  const { status, body } = await importCsv(
    [
      'from,to,status,locale',
      '/blog/hello-world/,/news/hello,301,en',
      '"/a,b",/news,302,',
      '/existing,/elsewhere,,',
      'not-a-path,/x,,',
      '/live,/x,,',
      '/blog/hello-world,/y,,',
      '"/quoted ""path""",/x,,',
      '/it-only,/solo,301,it',
      '/loop,/loop,,',
    ].join('\r\n'),
  )
  expect(status).toBe(200)
  expect(body).toEqual({
    created: 3,
    skipped: 2,
    errors: [
      {
        row: 5,
        message: expect.stringContaining('"not-a-path"'),
        reason: 'not_a_path',
        value: 'not-a-path',
      },
      { row: 6, message: expect.stringContaining('published page') },
      {
        row: 8,
        message: expect.stringContaining('"/quoted "path""'),
        reason: 'not_a_path',
        value: '/quoted "path"',
      },
      { row: 10, message: expect.stringContaining('itself') },
    ],
  })
  expect(await rules()).toEqual([
    'en /a,b -> /news 302',
    'en /blog/hello-world -> /news/hello 301',
    'en /existing -> /somewhere 301',
    'it /it-only -> /solo 301',
  ])
  const events = await host.query<{ context: unknown }>(
    `select context from core.audit_event where action = 'cms.redirect.imported'`,
  )
  expect(events).toEqual([{ context: { created: 3, skipped: 2, errors: 4 } }])
})

test('CSV import refuses files without the from/to header or with too many rows', async () => {
  expect((await importCsv('source,target\n/a,/b')).status).toBe(400)
  const rows = Array.from({ length: 5001 }, (_, i) => `/r${i},/t`)
  expect((await importCsv(['from,to', ...rows].join('\n'))).status).toBe(400)
  expect(await list()).toEqual([])
})

test('redirects need their permissions', async () => {
  const viewer = ['cms.redirects.view']
  expect((await host.call('GET', '/redirects', { as: viewer })).status).toBe(200)
  expect(
    (
      await host.call('POST', '/redirects', {
        as: viewer,
        body: { locale: 'en', from: '/a', to: '/b', status: 301 },
      })
    ).status,
  ).toBe(403)
  expect(
    (await host.call('POST', '/redirects/import', { as: viewer, body: { csv: '' } })).status,
  ).toBe(403)
  expect((await host.call('GET', '/redirects', { as: ['cms.pages.view'] })).status).toBe(403)
})

test('redirect paths are compared, stored and looked up in one canonical form', async () => {
  // Dot segments, repeated slashes and percent-escapes do not hide a loop or a repeat.
  expect((await create({ from: '/review-loop', to: '/x/../review-loop' })).body).toMatchObject({
    reason: 'redirect_loop',
  })
  expect((await create({ from: '/caf%C3%A9', to: '/menu' })).status).toBe(200)
  expect((await create({ from: '/café', to: '/carte' })).body).toMatchObject({
    reason: 'redirect_taken',
  })
  expect((await create({ from: '/a//b/./c/', to: '/d/%7Ee' })).status).toBe(200)
  expect(await rules()).toEqual(['en /a/b/c -> /d/~e 301', 'en /café -> /menu 301'])

  // What a public site asks for (the URL path) finds the rule.
  const resolved = await host.call('GET', `/resolve?path=${encodeURIComponent('/caf%C3%A9')}`, {
    as: null,
  })
  expect(resolved.body).toMatchObject({ kind: 'redirect', to: '/menu' })

  for (const bad of ['/x\\y', '//elsewhere.test/x', '/x%0Ay', '/x%', '/%2F%2Felsewhere.test'])
    expect((await create({ from: bad, to: '/z' })).status).toBe(400)

  const imported = await importCsv(['from,to', '/r/../loop,/loop', '/x\\y,/z'].join('\r\n'))
  expect(imported.body).toMatchObject({
    created: 0,
    errors: [
      { row: 2, message: expect.stringContaining('itself') },
      { row: 3, message: expect.stringContaining('not a path') },
    ],
  })
})

test('locale prefixes are compared as resolve sees them: no loop through the default prefix', async () => {
  // resolve answers /en/loop-review with a redirect to /loop-review: pointing back would loop.
  expect((await create({ from: '/loop-review', to: '/en/loop-review' })).body).toMatchObject({
    reason: 'redirect_loop',
  })
  expect((await create({ from: '/en/loop-review', to: '/loop-review' })).body).toMatchObject({
    reason: 'redirect_loop',
  })
  // The default prefix is dropped; another locale's prefix is a cross-locale target.
  expect((await create({ from: '/en/old', to: '/en/new' })).status).toBe(200)
  expect((await create({ from: '/old-it', to: '/it/nuovo' })).status).toBe(200)
  // A default-locale path under another locale's prefix is never resolved there.
  expect((await create({ from: '/it/x', to: '/y' })).status).toBe(400)
  expect(await rules()).toEqual(['en /old -> /new 301', 'en /old-it -> /it/nuovo 301'])

  const imported = await importCsv(['from,to', '/csv-loop,/en/csv-loop', '/it/z,/y'].join('\r\n'))
  expect(imported.body).toMatchObject({
    created: 0,
    errors: [
      { row: 2, message: expect.stringContaining('loop') },
      { row: 3, message: expect.stringContaining('prefix') },
    ],
  })
})

test('a path still under a locale prefix after the default prefix is dropped is refused', async () => {
  // /en/en/loop would be stored as /en/loop, which resolve redirects back to /loop: a cycle.
  for (const body of [
    { from: '/loop', to: '/en/en/loop' },
    { from: '/en/en/loop', to: '/loop' },
    { from: '/en/it/x', to: '/y' },
    { from: '/x', to: '/en/it/y' },
  ]) {
    const response = await create(body)
    expect(response.status).toBe(400)
    expect(response.body).toMatchObject({ message: expect.stringContaining('prefix') })
  }
  const imported = await importCsv(['from,to', '/loop,/en/en/loop', '/en/it/x,/y'].join('\r\n'))
  expect(imported.body).toMatchObject({
    created: 0,
    errors: [
      { row: 2, message: expect.stringContaining('prefix') },
      { row: 3, message: expect.stringContaining('prefix') },
    ],
  })
  expect(await rules()).toEqual([])
})

test('a redirect target may carry a query string, stored as written after its path', async () => {
  const made = await create({
    from: '/book',
    to: '  /caf%C3%A9//x/?topic=a%20b&step=consultant ',
  })
  expect(made.status).toBe(200)
  expect(made.body.to).toBe('/café/x?topic=a%20b&step=consultant')

  const edited = await host.call<Redirect>('PUT', `/redirects/${made.body.id}`, {
    body: { locale: 'en', from: '/book', to: '/en/booking?next=/a?b', status: 302 },
  })
  expect(edited.body).toMatchObject({ to: '/booking?next=/a?b', status: 302 })

  expect((await create({ from: '/spaced', to: '/booking ?topic=a' })).body).toMatchObject({
    to: '/booking?topic=a',
  })

  const fits = `/fits?${'x'.repeat(1024 - '/fits?'.length)}`
  expect((await create({ from: '/long', to: fits })).body).toMatchObject({ to: fits })

  const imported = await importCsv(
    ['from,to', '/csv,/booking?topic=citizenship&step=consultant', '/csv-bad,/booking?'].join(
      '\r\n',
    ),
  )
  expect(imported.body).toEqual({
    created: 1,
    skipped: 0,
    errors: [
      {
        row: 3,
        message: expect.stringContaining('query'),
        reason: 'not_a_path',
        value: '/booking?',
      },
    ],
  })
  expect(await rules()).toEqual([
    'en /book -> /booking?next=/a?b 302',
    'en /csv -> /booking?topic=citizenship&step=consultant 301',
    `en /long -> ${fits} 301`,
    'en /spaced -> /booking?topic=a 301',
  ])
})

test('a target with an empty or malformed query, a fragment or too many characters is refused', async () => {
  for (const to of [
    '/a?',
    '/a?x=1#top',
    '/a#top',
    '/a?x y',
    '/a?x\\y',
    '/a?x\ny',
    '/a%3Fb',
    '/a%3Fb?x=1',
    `/fits?${'x'.repeat(1025 - '/fits?'.length)}`,
  ]) {
    const refused = await create({ from: '/refused', to })
    expect(refused.status, to).toBe(400)
    expect(refused.body, to).toMatchObject({ message: expect.stringContaining('query') })
  }
  expect((await create({ from: '/x?y=1', to: '/z?y=1' })).status).toBe(400)
  expect(await rules()).toEqual([])
})

test('loops and chains compare the path of a target; a chain keeps the query of its end', async () => {
  expect((await create({ from: '/self', to: '/self?x=1' })).body).toMatchObject({
    reason: 'redirect_loop',
  })

  await create({ from: '/b', to: '/c' })
  await create({ from: '/a', to: '/b?x=1' })
  await create({ from: '/e', to: '/f?y=2' })
  await create({ from: '/d', to: '/e?x=1' })
  await create({ from: '/g', to: '/h?x=1' })
  await create({ from: '/h', to: '/i' })
  await create({ from: '/j', to: '/k?x=1' })
  await create({ from: '/k', to: '/l?y=2' })
  expect(await rules()).toEqual([
    'en /a -> /c?x=1 301',
    'en /b -> /c 301',
    'en /d -> /f?y=2 301',
    'en /e -> /f?y=2 301',
    'en /g -> /i?x=1 301',
    'en /h -> /i 301',
    'en /j -> /l?y=2 301',
    'en /k -> /l?y=2 301',
  ])

  expect((await create({ from: '/c', to: '/a?z=3' })).body).toMatchObject({
    reason: 'redirect_loop',
  })
  expect((await create({ from: '/i', to: '/g?z=3' })).body).toMatchObject({
    reason: 'redirect_loop',
  })
})

test('a redirect to a page keeps its query when the page moves', async () => {
  const created = (await host.create(page({ en: '/offer' }))).body
  await host.publish(created.id)
  await create({ from: '/promo', to: '/offer?utm_source=flyer' })

  await host.save(created.id, page({ en: '/deal' }))
  await host.publish(created.id)
  expect(await rules()).toEqual([
    'en /offer -> /deal 301 auto',
    'en /promo -> /deal?utm_source=flyer 301',
  ])
})

test('a refusal for not being a path carries the reason not_a_path; a locale prefix refusal has none', async () => {
  const target = await create({ from: '/x', to: '/a?' })
  expect(target.status).toBe(400)
  expect(target.body).toMatchObject({
    reason: 'not_a_path',
    value: '/a?',
    message: expect.stringContaining('is not a path'),
  })
  expect((await create({ from: 'no-slash', to: '/x' })).body).toMatchObject({
    reason: 'not_a_path',
  })
  const prefixed = await create({ from: '/it/x', to: '/y' })
  expect(prefixed.status).toBe(400)
  expect(prefixed.body).not.toHaveProperty('reason')

  const imported = await importCsv(['from,to', '/csv,/a?', '/it/z,/y'].join('\r\n'))
  expect(imported.body.errors).toEqual([
    {
      row: 2,
      message: expect.stringContaining('is not a path'),
      reason: 'not_a_path',
      value: '/a?',
    },
    { row: 3, message: expect.stringContaining('prefix') },
  ])
  expect(imported.body.errors[1]).not.toHaveProperty('reason')
})

const end = '/summer-citizenship-consultation'
const queryFor = (length: number) => `ref=${'x'.repeat(length - `${end}?ref=`.length)}`
const tooLong = { status: 409, body: expect.objectContaining({ reason: 'redirect_too_long' }) }

test('a chain whose flattened target would pass the length limit is refused, in either order', async () => {
  const query = queryFor(1025)
  await create({ from: '/offer-long', to: end })
  const follows = await create({ from: '/book-long', to: `/offer-long?${query}` })
  expect(follows).toMatchObject(tooLong)
  expect(follows.body).toMatchObject({ message: expect.stringMatching(/"\/book-long".*1024/) })
  expect(await rules()).toEqual([`en /offer-long -> ${end} 301`])

  await host.query('delete from cms.redirect')
  await create({ from: '/book-long', to: `/offer-long?${query}` })
  const repoints = await create({ from: '/offer-long', to: end })
  expect(repoints).toMatchObject(tooLong)
  expect(repoints.body).toMatchObject({ message: expect.stringMatching(/"\/book-long".*1024/) })
  expect(await rules()).toEqual([`en /book-long -> /offer-long?${query} 301`])

  const made = await create({ from: '/edit-long', to: '/elsewhere' })
  const edited = await host.call('PUT', `/redirects/${made.body.id}`, {
    body: { locale: 'en', from: '/offer-long', to: end, status: 301 },
  })
  expect(edited).toMatchObject(tooLong)
  expect(await rules()).toEqual([
    `en /book-long -> /offer-long?${query} 301`,
    'en /edit-long -> /elsewhere 301',
  ])
})

test('a chain whose flattened target is exactly at the length limit is accepted', async () => {
  const query = queryFor(1024)
  await create({ from: '/book-long', to: `/offer-long?${query}` })
  expect((await create({ from: '/offer-long', to: end })).status).toBe(200)
  await create({ from: '/next-long', to: end })
  expect((await create({ from: '/first-long', to: `/next-long?${query}` })).status).toBe(200)
  const flat = `${end}?${query}`
  expect(flat.length).toBe(1024)
  expect(await rules()).toEqual([
    `en /book-long -> ${flat} 301`,
    `en /first-long -> ${flat} 301`,
    `en /next-long -> ${end} 301`,
    `en /offer-long -> ${end} 301`,
  ])
})

test('a CSV row that would push a redirect over the length limit is a row error', async () => {
  const query = queryFor(1025)
  const imported = await importCsv(
    ['from,to', `/book-long,/offer-long?${query}`, `/offer-long,${end}`, '/after,/fine'].join(
      '\r\n',
    ),
  )
  expect(imported.body).toEqual({
    created: 2,
    skipped: 0,
    errors: [{ row: 3, message: expect.stringMatching(/"\/book-long".*1024/) }],
  })
  expect(await rules()).toEqual([
    'en /after -> /fine 301',
    `en /book-long -> /offer-long?${query} 301`,
  ])
})

test('a publish that would push a redirect over the length limit is refused and changes nothing', async () => {
  const created = (await host.create(page({ en: '/offer-long' }))).body
  await host.publish(created.id)
  const query = queryFor(1025)
  await create({ from: '/promo-long', to: `/offer-long?${query}` })

  await host.save(created.id, page({ en: end }))
  expect(await host.publish(created.id)).toMatchObject(tooLong)
  const resolve = (path: string) =>
    host.call('GET', `/resolve?path=${encodeURIComponent(path)}`, { as: null })
  expect((await resolve('/offer-long')).body).toMatchObject({ kind: 'page', id: created.id })
  expect((await resolve(end)).body).toMatchObject({ kind: 'not_found' })
  expect(await rules()).toEqual([`en /promo-long -> /offer-long?${query} 301`])
})

const resolve = async (path: string) =>
  (
    await host.call<ResolveResult>('GET', `/resolve?path=${encodeURIComponent(path)}`, {
      as: null,
    })
  ).body
const sitemapUrls = async (file: string) => {
  const response = await host.publicFetch(`https://host.test/api/cms/sitemaps/${file}`)
  return [...(await response.text()).matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1])
}

test('a page and an item with underscores in their path save, publish, resolve and are in the sitemap', async () => {
  const created = await host.create(page({ en: '/practice_areas', it: '/aree_di_attivita' }))
  expect(created.status).toBe(200)
  expect(created.body.draft.locales.en?.path).toBe('/practice_areas')
  expect((await host.publish(created.body.id)).status).toBe(200)
  expect(await resolve('/practice_areas')).toMatchObject({ kind: 'page', id: created.body.id })
  expect(await resolve('/it/aree_di_attivita')).toMatchObject({
    kind: 'page',
    id: created.body.id,
  })
  const pages = await sitemapUrls('cms.pages.xml')
  expect(pages).toContain('https://host.test/practice_areas')
  expect(pages).toContain('https://host.test/it/aree_di_attivita')

  const item = await host.call<Item>('POST', '/collections/posts/items', {
    body: {
      locales: { en: locale('/practice_areas/italian-real-estate') },
      data: { title: { en: 'Italian real estate' } },
    },
  })
  expect(item.status).toBe(200)
  expect((await host.publishDraft(`/items/${item.body.id}`)).status).toBe(200)
  expect(await resolve('/practice_areas/italian-real-estate')).toMatchObject({
    kind: 'item',
    id: item.body.id,
  })
  expect(await sitemapUrls('cms.items.posts.xml')).toContain(
    'https://host.test/practice_areas/italian-real-estate',
  )
})

test('paths that differ only by "_" and "-" are different paths, for pages and redirects', async () => {
  const underscore = (await host.create(page({ en: '/our_office' }))).body
  const dash = (await host.create(page({ en: '/our-office' }))).body
  expect((await host.publish(underscore.id)).status).toBe(200)
  expect((await host.publish(dash.id)).status).toBe(200)
  expect(await resolve('/our_office')).toMatchObject({ id: underscore.id })
  expect(await resolve('/our-office')).toMatchObject({ id: dash.id })

  await host.save(underscore.id, page({ en: '/the_office' }))
  await host.publish(underscore.id)
  expect(await rules()).toEqual(['en /our_office -> /the_office 301 auto'])
  expect(await resolve('/our_office')).toMatchObject({ kind: 'redirect', to: '/the_office' })
  expect(await resolve('/our-office')).toMatchObject({ kind: 'page', id: dash.id })

  expect((await create({ from: '/the_office', to: '/x' })).body).toMatchObject({
    reason: 'path_taken',
  })
  expect((await create({ from: '/the-office', to: '/the_office' })).status).toBe(200)
  expect(await resolve('/the-office')).toMatchObject({ kind: 'redirect', to: '/the_office' })
})

test('a refused path names the allowed characters; uppercase, dots and spaces stay refused', async () => {
  for (const path of [
    '/Practice_areas',
    '/practice.areas',
    '/practice areas',
    '/practice_areas/',
  ]) {
    const refused = await host.create(page({ en: path }))
    expect(refused.status, path).toBe(400)
    expect(refused.body).toMatchObject({
      message: expect.stringContaining('lowercase letters, digits, dashes and underscores'),
    })
  }
})
