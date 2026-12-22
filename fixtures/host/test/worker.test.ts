import { beforeAll, expect, test } from 'vitest'
import { adminQuery } from '../../../test/postgres/admin.ts'
import { useCountedConnections } from '../../../test/postgres/connections.ts'
import { useTestDatabase } from '../../../test/postgres/index.ts'
import worker, { type Env } from '../worker.ts'
import { makeHost, seedUser } from './support/users.ts'

const db = useTestDatabase()
const database = useCountedConnections(() => db.url)
const host = makeHost(() => db.url)
let cookie = ''
beforeAll(async () => {
  const user = await seedUser(db.url, { permissions: ['demo.notes.view'] })
  cookie = await host.signIn(user.email, user.password)
})

// Stands in for the ASSETS binding serving fixtures/host/public (html_handling "none").
const files: Record<string, string> = {
  '/admin/index.html': '<!doctype html><title>admin</title>',
  '/admin/assets/index-abc123.js': 'console.log(1)',
  '/admin/favicon.svg': '<svg/>',
  '/site/index.html': '<!doctype html><title>site</title>',
  '/site/assets/index-def456.js': 'console.log(2)',
}
const assets: Env['ASSETS'] = {
  fetch: async (request) => {
    const path = new URL(request.url).pathname
    const body = files[path]
    if (body === undefined) return new Response('not found', { status: 404 })
    // Like the real binding: the file's own ETag revalidates the cached copy.
    if (request.headers.get('if-none-match') === `"${path}"`)
      return new Response(null, { status: 304 })
    return new Response(body)
  },
}

const env = (): Env => ({ ...host.env(), ASSETS: assets })

async function request(path: string, headers: Record<string, string> = {}) {
  const pending: Array<Promise<unknown>> = []
  const response = await worker.fetch(new Request(`https://host.test${path}`, { headers }), env(), {
    waitUntil: (p) => pending.push(p),
  })
  const text = await response.text()
  await Promise.all(pending)
  const json = response.headers.get('content-type')?.includes('json')
  return {
    status: response.status,
    cacheControl: response.headers.get('cache-control'),
    body: json ? JSON.parse(text) : text,
  }
}

test('serves the demo module under /api/<module id> behind its policy', async () => {
  expect(await request('/api/demo/notes', { cookie })).toMatchObject({
    status: 200,
    body: [{ id: 1, body: 'hello from demo' }],
  })
})

test('a signed-in read asks the database only for its session and its permissions', async () => {
  const counted = makeHost(() => database.url)
  const { opened, transactions } = database
  await counted.request('GET', '/me', { cookie })
  const otherBackend = () => adminQuery(db.url, 'select 1')
  await otherBackend()
  const sessionAndPermissions = 2
  const connections = 2
  expect(database.transactions - transactions).toBe(sessionAndPermissions)
  expect(database.opened - opened).toBe(connections)
})

test('a forged session cookie is refused without the database', async () => {
  const offline = makeHost(() => 'postgres://postgres:postgres@127.0.0.1:1/postgres')
  const response = await offline.request('GET', '/me', {
    cookie: '__Secure-better-auth.session_token=forged.signature',
  })
  expect(response.status).toBe(401)
})

test('rejects a request without a user', async () => {
  expect((await request('/api/demo/notes')).status).toBe(401)
})

test('an API answer without its own Cache-Control is private, no-store (Workers Cache keeps no session reads)', async () => {
  expect(await request('/api/demo/notes', { cookie })).toMatchObject({
    status: 200,
    cacheControl: 'private, no-store',
  })
  expect((await request('/api/demo/notes')).cacheControl).toBe('private, no-store')
  // An answer that sets its own policy keeps it.
  expect((await request('/api/cms/site')).cacheControl).toBe('public, max-age=0, s-maxage=3600')
})

test('the cron runs the demo task as the system actor, and its afterCommit work lands', async () => {
  await worker.scheduled(
    { scheduledTime: Date.parse('2026-10-13T10:05:00Z'), cron: '*/5 * * * *' },
    env(),
  )
  expect(await request('/api/demo/ticks', { cookie })).toMatchObject({
    status: 200,
    body: [{ actor: 'system', confirmed: true }],
  })
})

test('serves nothing outside the API prefix and /admin', async () => {
  expect((await request('/demo/notes', { cookie })).status).toBe(404)
})

test('/admin/** falls back to index.html with no-store', async () => {
  for (const path of ['/admin', '/admin/', '/admin/demo/notes', '/admin/index.html']) {
    expect(await request(path)).toEqual({
      status: 200,
      cacheControl: 'no-store',
      body: files['/admin/index.html'],
    })
  }
})

test('hashed /admin/assets/* are immutable, a missing one is no-store; other admin files are served as they are', async () => {
  expect(await request('/admin/assets/index-abc123.js')).toEqual({
    status: 200,
    cacheControl: 'public, max-age=31536000, immutable',
    body: 'console.log(1)',
  })
  expect(await request('/admin/assets/missing.js')).toMatchObject({
    status: 404,
    cacheControl: 'no-store',
  })
  expect(await request('/admin/favicon.svg')).toMatchObject({ status: 200, body: '<svg/>' })
})

test('a revalidated admin file answers 304, not the index.html fallback', async () => {
  expect(
    await request('/admin/assets/index-abc123.js', {
      'if-none-match': '"/admin/assets/index-abc123.js"',
    }),
  ).toEqual({ status: 304, cacheControl: null, body: '' })
  expect(
    await request('/admin/favicon.svg', { 'if-none-match': '"/admin/favicon.svg"' }),
  ).toMatchObject({
    status: 304,
    body: '',
  })
})

test('the preview site: /site/** answers its index.html with no-store, hashed assets are immutable, a missing one is no-store', async () => {
  for (const path of ['/site', '/site/', '/site/?preview=p1&locale=en', '/site/about']) {
    expect(await request(path)).toEqual({
      status: 200,
      cacheControl: 'no-store',
      body: files['/site/index.html'],
    })
  }
  expect(await request('/site/assets/index-def456.js')).toEqual({
    status: 200,
    cacheControl: 'public, max-age=31536000, immutable',
    body: 'console.log(2)',
  })
  expect(await request('/site/assets/missing.js')).toMatchObject({
    status: 404,
    cacheControl: 'no-store',
  })
  expect((await request('/sitemap')).status).toBe(404)
  expect(await request('/admin/')).toMatchObject({ status: 200, body: files['/admin/index.html'] })
  expect(await request('/api/demo/notes', { cookie })).toMatchObject({ status: 200 })
})
