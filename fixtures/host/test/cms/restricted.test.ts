import type { PageDocument, PageSummary, PublicSite, ResolveResult } from '@opulonjs/cms/api'
import { expect, test } from 'vitest'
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

test('links, menus, system pages and the sitemap leave a restricted page out until it is published unrestricted', async () => {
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
  expect(await seen()).toEqual({
    menu: '/staff-news',
    system: '/contact',
    cards: cards('/staff-news'),
    sitemap: ['/contact', '/staff-news'],
  })
})
