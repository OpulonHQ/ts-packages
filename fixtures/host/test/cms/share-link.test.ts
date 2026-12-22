import type { Item, ItemPreview, PagePreview, ShareLink } from '@opulonjs/cms/api'
import { expect, test } from 'vitest'
import { locale, page, section, useCmsHost } from './helpers.ts'

const host = useCmsHost()

const heroPage = (title: string) =>
  page({ en: `/shared-${crypto.randomUUID()}` }, [section('hero', { title: { en: title } })])
const createPage = async (title = 'Shared draft') => (await host.create(heroPage(title))).body
const createPost = async (title: string) =>
  (
    await host.call<Item>('POST', '/collections/posts/items', {
      body: {
        locales: { en: locale(`/blog/${crypto.randomUUID()}`) },
        data: { title: { en: title } },
      },
    })
  ).body
const share = async (document: string) => {
  const { status, body } = await host.call<ShareLink>('POST', `${document}/share-link`)
  expect(status).toBe(200)
  return body
}
const open = <Body = PagePreview>(document: string, token: string, query = '') =>
  host.call<Body>('GET', `${document}/preview?token=${token}${query}`, { as: null })
const expire = (id: string) =>
  host.query(`update cms.preview_link set expires_at = now() where document_id = '${id}'`)

test("a share link opens its page's draft without a session, never cached or indexed", async () => {
  const { id } = await createPage()
  const { token } = await share(`/pages/${id}`)

  const shared = await open(`/pages/${id}`, token)
  expect(shared.status).toBe(200)
  expect(shared.body).toEqual((await host.call('GET', `/pages/${id}/preview`)).body)
  expect(shared.body.sections).toMatchObject([{ data: { title: 'Shared draft' } }])
  expect(shared.headers.get('cache-control')).toBe('private, no-store')
  expect(shared.headers.get('x-robots-tag')).toBe('noindex, nofollow')
  expect(shared.headers.has('cache-tag')).toBe(false)
})

test("a share link opens its item's draft in any content language, as saved last", async () => {
  const { id } = await createPost('First words')
  const { token } = await share(`/items/${id}`)
  expect((await open<ItemPreview>(`/items/${id}`, token)).body.data).toMatchObject({
    title: 'First words',
  })

  const saved = await host.saveDraft(`/items/${id}`, {
    locales: { en: locale(`/blog/${id}`), it: locale(`/blog/it-${id}`) },
    data: { title: { en: 'Later words', it: 'Parole dopo' } },
  })
  expect(saved.status).toBe(200)
  const italian = await open<ItemPreview>(`/items/${id}`, token, '&locale=it')
  expect(italian).toMatchObject({
    status: 200,
    body: { id, collection: 'posts', locale: 'it', data: { title: 'Parole dopo' } },
  })
  expect(italian.headers.get('cache-control')).toBe('private, no-store')
  expect(italian.headers.get('x-robots-tag')).toBe('noindex, nofollow')
})

test('an unknown, expired, revoked, replaced or misplaced token answers as no token does', async () => {
  const anonymous = async (document: string) => {
    const { status, body } = await host.call('GET', `${document}/preview`, { as: null })
    expect(status).toBe(401)
    return { status, body }
  }
  const refused = async (document: string, token: string) => {
    const { status, body } = await open(document, token)
    expect({ status, body }).toEqual(await anonymous(document))
  }

  const first = await createPage()
  const second = await createPage()
  const post = await createPost('Not shared')
  const { token } = await share(`/pages/${first.id}`)
  await refused(`/pages/${first.id}`, 'A'.repeat(43))
  await refused(`/pages/${first.id}`, '')
  await refused(`/pages/${second.id}`, token)
  await refused(`/items/${first.id}`, token)
  await refused(`/items/${post.id}`, token)
  await refused(`/pages/${crypto.randomUUID()}`, token)
  await refused('/pages/not-an-id', token)

  const replacement = await share(`/pages/${first.id}`)
  await refused(`/pages/${first.id}`, token)
  expect((await open(`/pages/${first.id}`, replacement.token)).status).toBe(200)

  expect((await host.call('DELETE', `/pages/${first.id}/share-link`)).status).toBe(204)
  await refused(`/pages/${first.id}`, replacement.token)

  const late = await share(`/pages/${second.id}`)
  await expire(second.id)
  await refused(`/pages/${second.id}`, late.token)
})

test('a share token opens nothing but the saved draft of its document', async () => {
  const { id, version } = await createPage()
  const { token } = await share(`/pages/${id}`)
  const draft = heroPage('Changed by a stranger')
  const anonymous: ReadonlyArray<readonly [string, string, unknown?]> = [
    ['POST', `/pages/${id}/preview`, draft],
    ['GET', `/pages/${id}`],
    ['GET', '/pages'],
    ['GET', `/pages/${id}/revisions`],
    ['PUT', `/pages/${id}/draft?version=${version}`, draft],
    ['POST', `/pages/${id}/publish?version=${version}`],
    ['DELETE', `/pages/${id}`],
    ['GET', '/settings/preview'],
    ['GET', '/menus/main/preview'],
    ['GET', `/pages/${id}/share-link`],
    ['POST', `/pages/${id}/share-link`],
    ['DELETE', `/pages/${id}/share-link`],
  ]
  for (const [method, path, body] of anonymous) {
    const withToken = `${path}${path.includes('?') ? '&' : '?'}token=${token}`
    const { status } = await host.call(method, withToken, { as: null, body })
    expect(`${method} ${path} ${status}`).toBe(`${method} ${path} 401`)
  }
  expect((await open(`/pages/${id}`, token)).body.sections).toMatchObject([
    { data: { title: 'Shared draft' } },
  ])
})

test('whoever may edit the document manages its link, which never shows the token again', async () => {
  const page = await createPage()
  const post = await createPost('Shared post')
  for (const [document, edit, view] of [
    [`/pages/${page.id}`, 'cms.pages.edit', 'cms.pages.view'],
    [`/items/${post.id}`, 'cms.collections.edit', 'cms.collections.view'],
  ] as const) {
    const path = `${document}/share-link`
    expect(await host.call('GET', path, { as: [edit] })).toMatchObject({ status: 200, body: null })
    for (const method of ['GET', 'POST', 'DELETE'])
      expect((await host.call(method, path, { as: [view] })).status).toBe(403)

    const created = await host.call<ShareLink>('POST', path, { as: [edit] })
    const { expiresAt } = created.body
    const days = (Date.parse(expiresAt) - Date.now()) / 86_400_000
    expect(days).toBeGreaterThan(6.99)
    expect(days).toBeLessThanOrEqual(7.01)
    expect((await host.call('GET', path, { as: [edit] })).body).toEqual({ expiresAt })

    expect((await host.call('DELETE', path, { as: [edit] })).status).toBe(204)
    expect((await host.call('GET', path, { as: [edit] })).body).toBeNull()
  }
  await share(`/pages/${page.id}`)
  await expire(page.id)
  expect((await host.call('GET', `/pages/${page.id}/share-link`)).body).toBeNull()
  expect((await host.call('POST', `/pages/${crypto.randomUUID()}/share-link`)).status).toBe(404)
})

test('creating and revoking are audited without the token, of which only a hash is stored', async () => {
  const { id } = await createPage()
  const { token, expiresAt } = await share(`/pages/${id}`)
  await host.call('DELETE', `/pages/${id}/share-link`)
  await host.call('DELETE', `/pages/${id}/share-link`)
  const events = await host.query<{ action: string; actor_name: string; context: unknown }>(
    `select * from core.audit_event where subject_id = '${id}' order by occurred_at`,
  )
  expect(events).toMatchObject([
    { action: 'cms.page.shareLinkCreated', actor_name: 'Eda Editor', context: { expiresAt } },
    { action: 'cms.page.shareLinkRevoked', actor_name: 'Eda Editor', context: { expiresAt } },
  ])
  expect(JSON.stringify(events)).not.toContain(token)

  const again = await share(`/pages/${id}`)
  const stored = await host.query(`select * from cms.preview_link where document_id = '${id}'`)
  expect(stored).toHaveLength(1)
  expect(JSON.stringify(stored)).not.toContain(again.token)
  expect((await host.call('DELETE', `/pages/${id}`)).status).toBe(204)
  expect(
    await host.query(`select 1 as left from cms.preview_link where document_id = '${id}'`),
  ).toEqual([])
})

test('an address that keeps guessing is held back; a working link from it still opens', async () => {
  const { id } = await createPage()
  const { token } = await share(`/pages/${id}`)
  const from = async (ip: string, guess: string) => {
    const { status, headers } = await host.publicFetch(
      `https://host.test/api/cms/pages/${id}/preview?token=${guess}`,
      { headers: { 'cf-connecting-ip': ip } },
    )
    return { status, cacheControl: headers.get('cache-control') }
  }
  const statuses = []
  for (let i = 0; i < 31; i++) statuses.push((await from('203.0.113.9', `guess-${i}`)).status)
  expect(statuses.slice(0, 30)).toEqual(Array.from({ length: 30 }, () => 401))
  expect(statuses[30]).toBe(429)
  expect((await from('203.0.113.9', 'guess')).cacheControl).toBe('private, no-store')
  expect((await from('203.0.113.9', token)).status).toBe(200)
  expect((await from('203.0.113.10', 'guess')).status).toBe(401)
})

test('a share link shows no private field of its page or item, by name or value', async () => {
  const cards = section('cards', {
    heading: { en: 'Open heading' },
    cards: [
      {
        id: crypto.randomUUID(),
        data: { title: { en: 'Open card' }, supplier: { en: 'secret-supplier' } },
      },
    ],
  })
  const { id } = (await host.create(page({ en: `/private-${crypto.randomUUID()}` }, [cards]))).body
  const post = await host.call<Item>('POST', '/collections/posts/items', {
    body: {
      locales: { en: locale(`/blog/${crypto.randomUUID()}`) },
      data: { title: { en: 'Open post' }, internalNote: { en: 'secret-note' } },
    },
  })
  for (const [document, shown, name, value] of [
    [`/pages/${id}`, 'Open card', 'supplier', 'secret-supplier'],
    [`/items/${post.body.id}`, 'Open post', 'internalNote', 'secret-note'],
  ] as const) {
    expect(JSON.stringify((await host.call('GET', document)).body)).toContain(value)
    const { status, body } = await open(document, (await share(document)).token)
    expect(status).toBe(200)
    const answer = JSON.stringify(body)
    expect(answer).toContain(shown)
    expect(answer).not.toContain(name)
    expect(answer).not.toContain(value)
  }
})

test('an item of an unrouted collection has no share link, nor one left from when it was routed', async () => {
  const category = await host.call<Item>('POST', '/collections/categories/items', {
    body: { locales: {}, data: { name: { en: 'Unrouted' } } },
  })
  const refused = await host.call('POST', `/items/${category.body.id}/share-link`)
  expect(refused).toMatchObject({ status: 404, body: { _tag: 'CmsNotFound' } })

  const { id } = await createPost('Routed for now')
  const { token } = await share(`/items/${id}`)
  expect((await open(`/items/${id}`, token)).status).toBe(200)
  await host.query(`update cms.document set key = 'categories' where id = '${id}'`)
  const anonymous = await host.call('GET', `/items/${id}/preview`, { as: null })
  const { status, body } = await open(`/items/${id}`, token)
  expect({ status, body }).toEqual({ status: 401, body: anonymous.body })
  expect((await host.call('DELETE', `/items/${id}/share-link`)).status).toBe(204)
})
