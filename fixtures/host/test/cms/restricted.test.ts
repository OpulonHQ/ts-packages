import type {
  PageDocument,
  PageSummary,
  PublicSite,
  ResolvedPage,
  ResolveResult,
  ShareLink,
} from '@opulonjs/cms/api'
import { expect, test } from 'vitest'
import { files } from '../media/helpers.ts'
import { page, section, useCmsHost } from './helpers.ts'

const host = useCmsHost()

const read = <Body>(path: string) => host.call<Body>('GET', path, { as: null })
const resolve = (path: string) => read<ResolveResult>(`/resolve?path=${encodeURIComponent(path)}`)
const restrict = (document: PageDocument): PageDocument => ({ ...document, restricted: true })
const publish = async (document: PageDocument) => {
  const created = await host.create(document)
  expect((await host.publish(created.body.id)).status).toBe(200)
  return created.body.id
}
const redirect = (from: string, to: string) =>
  host.call('POST', '/redirects', { body: { locale: 'en', from, to, status: 302 } })

test('a restricted page answers as if it were unpublished, and nothing about its address is cached', async () => {
  await publish(restrict(page({ en: '/staff', it: '/personale' })))
  await publish(restrict(page({ en: '/handbook/leave' })))
  await redirect('/handbook/*', '/about')

  for (const [path, body] of [
    ['/staff', { kind: 'not_found', locale: 'en' }],
    ['/it/personale', { kind: 'not_found', locale: 'it' }],
    ['/handbook/leave', { kind: 'redirect', locale: 'en', to: '/about', status: 302 }],
  ] as const) {
    const answer = await resolve(path)
    expect(answer.body).toEqual(body)
    expect(answer.headers.get('cache-control')).toBe('private, no-store')
    expect(answer.headers.get('cache-tag')).toBeNull()
  }
  expect((await resolve('/handbook/other')).headers.get('cache-control')).toContain('public')
})

test('links, menus, system pages and the sitemap follow the published setting, not the draft', async () => {
  const target = page({ en: '/staff-news' })
  const id = await publish(restrict(target))
  const { rows } = (await host.call<{ rows: ReadonlyArray<PageSummary> }>('GET', '/pages')).body
  const contact = rows.find((row) => row.systemKey === 'contact')!.id
  const contactPage = page({ en: '/contact' })
  await host.save(contact, restrict(contactPage))
  await host.publish(contact)
  const card = {
    id: crypto.randomUUID(),
    data: { title: { en: 'News' }, link: { type: 'page', id } },
  }
  await publish(page({ en: '/links' }, [section('cards', { cards: [card] })]))
  await host.saveDraft('/menus/main', {
    items: [
      { id: crypto.randomUUID(), label: { en: 'News' }, link: { type: 'page', id }, children: [] },
    ],
  })
  await host.publishDraft('/menus/main')

  const seen = async () => {
    const site = await read<PublicSite>('/site')
    const links = await resolve('/links')
    const sitemap = await host.publicFetch('https://host.test/api/cms/sitemaps/cms.pages.xml')
    for (const answer of [site, links])
      expect(answer.headers.get('cache-tag')?.split(',')).toContain(`cms:page:${id}`)
    expect(site.headers.get('cache-tag')?.split(',')).toContain(`cms:page:${contact}`)
    return {
      menu: site.body.menus['main']?.[0]?.href,
      system: site.body.systemPages['contact'],
      cards: links.body.kind === 'page' && links.body.sections[0]?.data['cards'],
      sitemap: [...(await sitemap.text()).matchAll(/<loc>https:\/\/host\.test(.*?)<\/loc>/g)]
        .map((match) => match[1])
        .filter((path) => path === '/staff-news' || path === '/contact')
        .sort(),
    }
  }
  const cards = (href: string | null) => [
    { id: card.id, data: { title: 'News', link: { type: 'page', id, href } } },
  ]
  const leftOut = {
    menu: null,
    system: null,
    cards: cards(null),
    sitemap: [],
  }
  expect(await seen()).toEqual(leftOut)

  await host.save(id, target)
  await host.save(contact, contactPage)
  expect(await seen()).toEqual(leftOut)

  host.purged.length = 0
  await host.publish(id)
  expect(host.purged.flat()).toEqual(expect.arrayContaining([`cms:page:${id}`, 'cms:routes']))
  await host.publish(contact)
  const shown = {
    menu: '/staff-news',
    system: '/contact',
    cards: cards('/staff-news'),
    sitemap: ['/contact', '/staff-news'],
  }
  expect(await seen()).toEqual(shown)

  await host.save(id, restrict(target))
  await host.save(contact, restrict(contactPage))
  expect(await seen()).toEqual(shown)
  await host.publish(id)
  await host.publish(contact)
  expect(await seen()).toEqual(leftOut)
})

const viewer = ['cms.restricted.view']
const open = (path: string, as: ReadonlyArray<string> | null = viewer) =>
  host.call<ResolvedPage>('GET', `/restricted?path=${encodeURIComponent(path)}`, { as })

test('staff with the permission open a restricted page with its images and its links to other restricted pages', async () => {
  const image = await host.upload(files.png(800, 600), 'rota.png', { en: 'Rota' })
  const linked = await publish(restrict(page({ en: '/rota/archive', it: '/turni/archivio' })))
  const card = { title: { en: 'Archive' }, link: { type: 'page', id: linked } }
  const id = await publish(
    restrict(
      page({ en: '/rota', it: '/turni' }, [
        section('hero', { title: { en: 'Rota' }, image }),
        section('cards', { cards: [{ id: crypto.randomUUID(), data: card }] }),
      ]),
    ),
  )

  const answer = await open('/it/turni')
  expect(answer.status).toBe(200)
  expect(answer.body).toMatchObject({
    kind: 'page',
    id,
    locale: 'it',
    path: '/it/turni',
    alternates: [
      { locale: 'en', path: '/rota' },
      { locale: 'it', path: '/it/turni' },
    ],
    sections: [
      { data: { title: 'Rota', image: { id: image } } },
      { data: { cards: [{ data: { link: { id: linked, href: '/it/turni/archivio' } } }] } },
    ],
  })
  expect(answer.headers.get('cache-control')).toBe('private, no-store')
  expect(answer.headers.get('cache-tag')).toBeNull()

  expect((await open('/rota', null)).status).toBe(401)
  expect((await open('/rota', ['cms.pages.view', 'cms.pages.edit'])).status).toBe(403)
})

test('the editor preview of a restricted page keeps its links to other restricted pages, a share link does not', async () => {
  const linked = await publish(restrict(page({ en: '/minutes/archive' })))
  const card = { title: { en: 'Archive' }, link: { type: 'page', id: linked } }
  const draft = page({ en: '/minutes' }, [
    section('cards', { cards: [{ id: crypto.randomUUID(), data: card }] }),
  ])
  const { id } = (await host.create(restrict(draft))).body
  const { token } = (await host.call<ShareLink>('POST', `/pages/${id}/share-link`)).body
  const link = (href: string | null) => ({
    sections: [{ data: { cards: [{ data: { link: { id: linked, href } } }] } }],
  })
  const path = `/pages/${id}/preview`

  expect((await host.call('GET', path)).body).toMatchObject(link('/minutes/archive'))
  const unsaved = await host.call('POST', path, { body: restrict(draft) })
  expect(unsaved.body).toMatchObject(link('/minutes/archive'))
  expect((await host.call('POST', path, { body: draft })).body).toMatchObject(link(null))
  expect((await read(`${path}?token=${token}`)).body).toMatchObject(link(null))
})

test('the restricted endpoint answers 404 for any page that is not published as restricted', async () => {
  await publish(page({ en: '/open' }))
  await host.create(restrict(page({ en: '/restricted-draft' })))
  for (const path of ['/open', '/restricted-draft', '/nowhere', '/%2Fevil.example']) {
    const answer = await open(path)
    expect(answer.status, path).toBe(404)
    expect(answer.headers.get('cache-control')).toBe('private, no-store')
  }
})

test('cms.restricted.view alone opens no cms screen, preview or cache purge status', async () => {
  const id = await publish(restrict(page({ en: '/staff-only' })))
  for (const path of ['/pages', `/pages/${id}`, `/pages/${id}/preview`])
    expect((await host.call('GET', path, { as: viewer })).status, path).toBe(403)
  const purges = await host.fetchAs(viewer)('https://host.test/api/cache-purges')
  expect(purges.status).toBe(403)
})

test('the pages list says what visitors get now: the published setting, or the draft of an unpublished page', async () => {
  const document = page({ en: '/listed' })
  const { id } = (await host.create(restrict(document))).body
  const listed = async () => {
    const { rows } = (await host.call<{ rows: ReadonlyArray<PageSummary> }>('GET', '/pages')).body
    return rows.find((row) => row.id === id)?.restricted
  }
  expect(await listed()).toBe(true)
  await host.publish(id)
  await host.save(id, document)
  expect(await listed()).toBe(true)
  await host.publish(id)
  await host.save(id, restrict(document))
  expect(await listed()).toBe(false)
})
