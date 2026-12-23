// The built Nuxt Worker in workerd (TSPACK-38): drives `.output/server/index.mjs`'s own `fetch`
// through Miniflare, so the cloudflare-module preset's real dispatch is what gets checked, not a
// stand-in for it. Run with `pnpm --filter @opulonjs-fixtures/nuxt test:built` after `pnpm build`
// (the bootstrap CLI runs from packages/core/dist), with DATABASE_URL_TEST set as for `pnpm test`.
// A throwaway database is created, migrated and dropped; every check prints its evidence.
import { execFileSync } from 'node:child_process'
import { readdirSync } from 'node:fs'
import { randomBytes } from 'node:crypto'
import { fileURLToPath } from 'node:url'
import { Miniflare } from 'miniflare'
import pg from 'pg'

const nuxt = fileURLToPath(new URL('../', import.meta.url))
const host = fileURLToPath(new URL('../../host/', import.meta.url))
const cli = fileURLToPath(new URL('../../../packages/core/dist/cli.mjs', import.meta.url))
const origin = 'http://localhost'

function check(condition: unknown, message: string): asserts condition {
  if (!condition) throw new Error(`test:built failed: ${message}`)
}

const adminUrl = process.env.DATABASE_URL_TEST
check(adminUrl, 'DATABASE_URL_TEST is required')
const name = `tspack_built_${randomBytes(4).toString('hex')}`
const url = new URL(adminUrl)
url.pathname = `/${name}`
const databaseUrl = url.toString()

const admin = async (sql: string) => {
  const client = new pg.Client({ connectionString: adminUrl })
  await client.connect()
  try {
    await client.query(sql)
  } finally {
    await client.end()
  }
}

const opulon = (args: Array<string>) =>
  execFileSync(process.execPath, [cli, ...args, '--server', 'server/opulon.ts'], {
    cwd: host,
    encoding: 'utf8',
    env: { ...process.env, DATABASE_URL_DIRECT: databaseUrl, USERS_BASE_URL: origin },
  })

await admin(`create database ${name}`)
let mf: Miniflare | undefined
try {
  // Every module of the build, entry first: Nitro's chunks are loaded through dynamic imports
  // Miniflare cannot trace.
  const server = `${nuxt}.output/server/`
  const chunks = readdirSync(server, { recursive: true, encoding: 'utf8' })
    .filter((file) => file.endsWith('.mjs') && file !== 'index.mjs')
    .map((file) => ({ type: 'ESModule' as const, path: `${server}${file}` }))
  const worker = (mf = new Miniflare({
    modulesRoot: server,
    modules: [{ type: 'ESModule', path: `${server}index.mjs` }, ...chunks],
    compatibilityDate: '2026-07-30',
    compatibilityFlags: ['nodejs_compat'],
    assets: {
      directory: `${nuxt}.output/public`,
      binding: 'ASSETS',
      routerConfig: { has_user_worker: true },
    },
    hyperdrives: { HYPERDRIVE: databaseUrl },
    bindings: {
      OPULON_BUILD_ID: 'test-built',
      USERS_BASE_URL: origin,
      USERS_AUTH_SECRET: randomBytes(32).toString('hex'),
    },
  }))
  opulon(['migrate'])
  const email = `owner@example.test`
  const link = /accept-invitation#token=(\S+)/.exec(
    opulon(['users', 'invite-super-admin', '--email', email]),
  )
  check(link, 'no invitation link')

  let cookie = ''
  const call = async (method: string, path: string, body?: unknown, accept?: string) => {
    const response = await worker.dispatchFetch(`${origin}${path}`, {
      method,
      headers: {
        origin,
        ...(cookie ? { cookie } : {}),
        ...(accept ? { accept } : {}),
        ...(body === undefined ? {} : { 'content-type': 'application/json' }),
      },
      body: body === undefined ? undefined : JSON.stringify(body),
      redirect: 'manual',
    })
    const text = await response.text()
    return { response, text }
  }

  const password = 'test built password'
  const accepted = await call('POST', '/api/users/invitations/accept', {
    token: decodeURIComponent(link[1]!),
    name: 'Owner',
    password,
  })
  check(
    accepted.response.status === 204,
    `accept ${accepted.response.status} ${accepted.text.slice(0, 300)}`,
  )
  const signedIn = await call('POST', '/api/users/auth/sign-in', { email, password })
  check(signedIn.response.status === 200, `sign-in ${signedIn.response.status}`)
  cookie = signedIn.response.headers
    .getSetCookie()
    .map((c) => c.split(';')[0]!)
    .filter((c) => !c.endsWith('='))
    .join('; ')

  const signedOutOrders = await worker.dispatchFetch(`${origin}/shop/orders`)
  const refusal = await signedOutOrders.text()
  check(
    signedOutOrders.status === 401 && refusal === '{"_tag":"Unauthorized"}',
    `/shop/orders signed out ${signedOutOrders.status} ${refusal}`,
  )
  const orders = await call('GET', '/shop/orders')
  const ordersPolicy = orders.response.headers.get('cache-control')
  check(orders.response.status === 200, `/shop/orders ${orders.response.status} ${orders.text}`)
  check(orders.text.includes('"orders":[]'), `/shop/orders body ${orders.text}`)
  check(ordersPolicy === 'private, no-store', `/shop/orders Cache-Control ${ordersPolicy}`)
  console.log(`ok  /shop/orders (staff route): 401 signed out, 200 for the owner: ${orders.text}`)

  const path = '/built-page'
  const created = await call('POST', '/api/cms/pages', {
    locales: {
      en: {
        path,
        available: true,
        seo: { title: 'Built', description: '', image: null, noindex: true },
      },
    },
    sections: [{ id: crypto.randomUUID(), type: 'hero', data: { title: { en: 'Built page' } } }],
  })
  check(created.response.status === 200, `create ${created.response.status} ${created.text}`)
  const { id, version } = JSON.parse(created.text) as { id: string; version: number }
  const published = await call('POST', `/api/cms/pages/${id}/publish?version=${version}`)
  check(published.response.status === 200, `publish ${published.response.status}`)

  const staffPath = '/built-staff-page'
  const staffPage = await call('POST', '/api/cms/pages', {
    locales: {
      en: {
        path: staffPath,
        available: true,
        seo: { title: 'Staff', description: '', image: null, noindex: false },
      },
    },
    sections: [{ id: crypto.randomUUID(), type: 'hero', data: { title: { en: 'Staff rota' } } }],
    restricted: true,
  })
  check(staffPage.response.status === 200, `create ${staffPath} ${staffPage.text}`)
  const staff = JSON.parse(staffPage.text) as { id: string; version: number }
  const staffPublished = await call(
    'POST',
    `/api/cms/pages/${staff.id}/publish?version=${staff.version}`,
  )
  check(staffPublished.response.status === 200, `publish ${staffPath} ${staffPublished.text}`)
  const ownerCookie = cookie
  for (const [label, sent, status] of [
    ['signed out', '', 404],
    ['owner', ownerCookie, 200],
    ['signed out after the owner', '', 404],
  ] as const) {
    cookie = sent
    const visit = await call('GET', staffPath, undefined, 'text/html')
    const policy = visit.response.headers.get('cache-control')
    const visitTags = visit.response.headers.get('cache-tag')
    check(visit.response.status === status, `${staffPath} ${label} ${visit.response.status}`)
    check(visit.text.includes('Staff rota') === (status === 200), `${staffPath} ${label} body`)
    check(policy === 'private, no-store', `${staffPath} ${label} Cache-Control ${policy}`)
    check(visitTags === null, `${staffPath} ${label} Cache-Tag ${visitTags}`)
    console.log(`ok  ${staffPath} (staff only), ${label}: ${status}, Cache-Control: ${policy}`)
  }
  cookie = ''
  const json = await call('GET', staffPath, undefined, 'application/json')
  const jsonPolicy = json.response.headers.get('cache-control')
  check(json.response.status === 404, `${staffPath} as JSON ${json.response.status}`)
  check(jsonPolicy === 'no-cache', `${staffPath} as JSON Cache-Control ${jsonPolicy}`)
  cookie = ownerCookie

  const share = await call('POST', `/api/cms/pages/${id}/share-link`)
  check(share.response.status === 200, `share-link ${share.response.status} ${share.text}`)
  const { token } = JSON.parse(share.text) as { token: string }
  cookie = ''
  for (const [label, value, opens] of [
    ['shared draft', token, true],
    ['wrong token', 'wrong-token', false],
  ] as const) {
    const shared = await call('GET', `${path}?preview=${id}&token=${value}`)
    const sent = Object.fromEntries(
      ['cache-control', 'cache-tag', 'referrer-policy', 'x-robots-tag'].map((header) => [
        header,
        shared.response.headers.get(header),
      ]),
    )
    check(shared.text.includes('Built page') === opens, `${label} body ${shared.text}`)
    check(sent['cache-control'] === 'private, no-store', `${label} ${JSON.stringify(sent)}`)
    check(sent['cache-tag'] === null, `${label} ${JSON.stringify(sent)}`)
    check(sent['referrer-policy'] === 'no-referrer', `${label} ${JSON.stringify(sent)}`)
    check(sent['x-robots-tag'] === 'noindex, nofollow', `${label} ${JSON.stringify(sent)}`)
    console.log(`ok  ${label}, signed out: ${opens ? 'opens' : 'no draft'} ${JSON.stringify(sent)}`)
  }

  // The personalized `send` route: no Cache-Control of its own, so the plugin's default.
  cookie = 'name=alice'
  const hello = await call('GET', '/hello')
  const helloPolicy = hello.response.headers.get('cache-control')
  check(hello.text === 'Hello alice', `/hello body ${hello.text}`)
  check(helloPolicy === 'private, no-store', `/hello Cache-Control ${helloPolicy}`)
  console.log(`ok  /hello (send, cookie): ${hello.text}, Cache-Control: ${helloPolicy}`)

  // The opted-in cms page: public under its tags.
  cookie = ''
  const page = await call('GET', path)
  const pagePolicy = page.response.headers.get('cache-control')
  const tags = page.response.headers.get('cache-tag')
  check(page.response.status === 200, `${path} ${page.response.status}`)
  check(pagePolicy?.startsWith('public'), `${path} Cache-Control ${pagePolicy}`)
  check(tags?.split(',').includes(`cms:page:${id}`), `${path} Cache-Tag ${tags}`)
  console.log(`ok  ${path} (opted in): Cache-Control: ${pagePolicy}, Cache-Tag: ${tags}`)
  const pageUrl = new URL(path, await worker.ready).href
  const head = page.text.slice(0, page.text.indexOf('</head>'))
  for (const tag of [
    '<meta name="robots" content="noindex">',
    '<meta property="og:title" content="Built">',
    `<link rel="canonical" href="${pageUrl}">`,
    `<link rel="alternate" hreflang="x-default" href="${pageUrl}">`,
  ])
    check(head.includes(tag), `${path} head has no ${tag}: ${head}`)
  console.log(`ok  ${path} head: buildHead through useHead`)
  console.log('test:built passed')
} finally {
  // The database goes even when Miniflare never started or fails to stop.
  try {
    await mf?.dispose()
  } finally {
    await admin(`drop database ${name} with (force)`)
  }
}
