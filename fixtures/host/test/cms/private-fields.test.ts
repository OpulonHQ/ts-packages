import {
  CmsReadGroup,
  defineCms,
  fields,
  type Item,
  type ItemPage,
  type ItemPreview,
  type ItemRevision,
  type Page,
  type PagePreview,
  type PublicItems,
  type RevisionList,
  type SettingsPreview,
  type SiteSettings,
} from '@opulonjs/cms/api'
import { cms } from '@opulonjs/cms/server'
import { composeServer, core } from '@opulonjs/core'
import { emails } from '@opulonjs/emails/server'
import { media } from '@opulonjs/media/server'
import { users } from '@opulonjs/users/server'
import { Schema } from 'effect'
import { beforeAll, expect, test } from 'vitest'
import { contentLocales, definitions } from '../../cms/definitions.ts'
import { files } from '../media/helpers.ts'
import { locale, page, section, useCmsHost } from './helpers.ts'

const options = [{ value: 'secret-select', label: 'Hidden' }] as const
const group = {
  shown: fields.text({ label: 'Shown' }),
  related: fields.reference({ label: 'Related', collection: 'keys' }),
  parts: fields.list({
    label: 'Parts',
    item: {
      name: fields.text({ label: 'Name' }),
      hiddenPart: fields.text({ label: 'Part', private: true }),
      hiddenPartLink: fields.link({ label: 'Part link', private: true }),
    },
  }),
  hiddenText: fields.text({ label: 'Text', private: true }),
  hiddenCode: fields.text({ label: 'Code', private: true, localized: false }),
  hiddenArea: fields.textarea({ label: 'Area', private: true }),
  hiddenNumber: fields.number({ label: 'Number', private: true }),
  hiddenSelect: fields.select({ label: 'Select', private: true, options }),
  hiddenFlag: fields.boolean({ label: 'Flag', private: true }),
  hiddenBody: fields.richText({ label: 'Body', private: true, formats: ['image'] }),
  hiddenMedia: fields.media({ label: 'Media', private: true }),
  hiddenLink: fields.link({ label: 'Link', private: true }),
  hiddenReference: fields.reference({ label: 'Reference', private: true, collection: 'keys' }),
  hiddenCustom: fields.custom({
    label: 'Custom',
    private: true,
    widget: 'color',
    schema: Schema.Unknown,
  }),
  hiddenList: fields.list({
    label: 'List',
    private: true,
    item: { note: fields.text({ label: 'Note' }) },
  }),
}

const keys = {
  label: 'Keys',
  titleField: 'importKey',
  filters: ['source', 'synced'],
  defaultSort: 'importKey:asc',
  fields: {
    name: fields.text({ label: 'Name' }),
    importKey: fields.text({
      label: 'Import key',
      private: true,
      localized: false,
      required: true,
    }),
    source: fields.select({
      label: 'Source',
      private: true,
      options: [
        { value: 'wordpress', label: 'WordPress' },
        { value: 'manual', label: 'Manual' },
      ],
    }),
    synced: fields.boolean({ label: 'Synced', private: true }),
    manual: fields.richText({ label: 'Manual' }),
    steps: fields.list({
      label: 'Steps',
      item: {
        text: fields.richText({ label: 'Text' }),
        draft: fields.richText({ label: 'Draft', private: true }),
      },
    }),
  },
} as const

const host = useCmsHost(
  composeServer({
    modules: [
      core(),
      emails({ from: 'Test <noreply@example.test>', brand: { name: 'Test' } }),
      users(),
      media({ widths: [320] }),
      cms({
        definitions: {
          ...definitions,
          sections: { ...definitions.sections, offer: { label: 'Offer', fields: group } },
          collections: {
            ...definitions.collections,
            events: { label: 'Events', routed: true, fields: group },
            ...defineCms({ sections: {}, systemPages: {}, collections: { keys } }).collections,
          },
          settings: { fields: { ...definitions.settings.fields, ...group } },
        },
      }),
    ],
    contentLocales,
  }),
)

const target = crypto.randomUUID()
const reference = crypto.randomUUID()
const inlineImage = crypto.randomUUID()
const secrets = [
  /hidden/i,
  /secret-/i,
  /424242/,
  ...[target, reference, inlineImage].map((id) => new RegExp(id)),
]
const traces = (text: string) => secrets.filter((secret) => secret.test(text))

const content = (cover: string) => ({
  shown: { en: 'Visible text' },
  parts: [
    {
      id: crypto.randomUUID(),
      data: {
        name: { en: 'Visible part' },
        hiddenPart: { en: 'secret-part' },
        hiddenPartLink: { type: 'item', id: target },
      },
    },
  ],
  hiddenText: { en: 'secret-text', it: 'secret-testo' },
  hiddenCode: 'secret-code',
  hiddenArea: { en: 'secret-area' },
  hiddenNumber: 424242,
  hiddenSelect: 'secret-select',
  hiddenFlag: true,
  hiddenBody: { en: `<p>secret-body</p><img data-media="${inlineImage}">` },
  hiddenMedia: cover,
  hiddenLink: { type: 'page', id: target },
  hiddenReference: reference,
  hiddenCustom: { code: 'secret-custom' },
  hiddenList: [{ id: crypto.randomUUID(), data: { note: { en: 'secret-note' } } }],
})

const create = async (collection: string, data: Record<string, unknown>, locales = {}) => {
  const { status, body } = await host.call<Item>('POST', `/collections/${collection}/items`, {
    body: { locales, data },
  })
  expect(status).toBe(200)
  return body
}
const publishItem = async (...args: Parameters<typeof create>) => {
  const item = await create(...args)
  expect((await host.publishDraft(`/items/${item.id}`)).status).toBe(200)
  return item
}

let cover: string
let data: ReturnType<typeof content>
let offer: Page
let event: Item
beforeAll(async () => {
  cover = await host.upload(files.png(800, 600), 'secret-cover.png', { en: 'secret-alt' })
  data = content(cover)
  offer = (await host.create(page({ en: '/offer', it: '/offerta' }, [section('offer', data)]))).body
  expect((await host.publish(offer.id)).status).toBe(200)
  event = await publishItem('events', data, { en: locale('/event'), it: locale('/evento') })
  await host.saveDraft('/settings', { data })
  expect((await host.publishDraft('/settings')).status).toBe(200)
  const items = [
    { id: crypto.randomUUID(), label: { en: 'Offer' }, link: { type: 'page', id: offer.id } },
    { id: crypto.randomUUID(), label: { en: 'Event' }, link: { type: 'item', id: event.id } },
  ].map((item) => ({ ...item, children: [] }))
  await host.saveDraft('/menus/main', { items })
  expect((await host.publishDraft('/menus/main')).status).toBe(200)
})

const shows = 'Visible part'
const publicAnswers = {
  resolve: [
    ['/resolve?path=/offer', shows],
    ['/resolve?path=/it/offerta', shows],
    ['/resolve?path=/event', shows],
    ['/resolve?path=/it/evento', shows],
  ],
  site: [
    ['/site', shows],
    ['/site?locale=it', shows],
  ],
  collection: [
    ['/collections/events', shows],
    ['/collections/events?locale=it', shows],
    ['/collections/events?locale=it&locales=all', shows],
    ['/collections/events?sort=hiddenCode:asc', 'CmsInvalid'],
    ['/collections/events?search=visible', shows],
  ],
  sitemapIndex: [['/sitemap.xml', 'cms.items.events.xml']],
  sitemap: [
    ['/sitemaps/cms.pages.xml', '/offer'],
    ['/sitemaps/cms.items.events.xml', '/event'],
  ],
}

test('the walk below covers every public endpoint', () => {
  expect(Object.keys(publicAnswers).toSorted()).toEqual(
    Object.keys(CmsReadGroup.endpoints).toSorted(),
  )
})

test.each(Object.values(publicAnswers).flat())(
  'an anonymous %s holds no private name, value or cache tag',
  async (path, expected) => {
    const response = await host.publicFetch(`https://host.test/api/cms${path}`)
    const answer = JSON.stringify([...response.headers]) + (await response.text())
    expect(answer).toContain(expected)
    expect(traces(answer)).toEqual([])
    expect(answer).not.toContain(cover)
  },
)

test('drafts previewed for the public site leave private fields out', async () => {
  const previews = [
    await host.call<PagePreview>('GET', `/pages/${offer.id}/preview`),
    await host.call<PagePreview>('POST', `/pages/${offer.id}/preview`, { body: offer.draft }),
    await host.call<ItemPreview>('GET', `/items/${event.id}/preview`),
    await host.call<SettingsPreview>('GET', '/settings/preview'),
  ]
  for (const { status, body } of previews) {
    expect(status).toBe(200)
    const text = JSON.stringify(body)
    expect(traces(text)).toEqual([])
    expect(text).not.toContain(cover)
    expect(text).toContain('Visible part')
  }
})

test('a public sort by a private field is refused like one by an unknown field', async () => {
  const sorted = (name: string) =>
    host.call('GET', `/collections/events?sort=${name}:asc`, { as: null })
  const unknown = await sorted('nothing')
  expect(unknown.status).toBe(400)
  const refused = await sorted('hiddenCode')
  expect(refused.status).toBe(400)
  expect(refused.body).toEqual(unknown.body)
})

test('a public ref matches a public reference field and never a private one', async () => {
  const shared = crypto.randomUUID()
  const open = await publishItem('events', { related: shared }, { en: locale('/open') })
  await publishItem('events', { hiddenReference: shared }, { en: locale('/closed') })
  const { body } = await host.call<PublicItems>('GET', `/collections/events?ref=${shared}`, {
    as: null,
  })
  expect(body).toMatchObject({ total: 1, rows: [{ id: open.id }] })
})

test('the Admin API reads, saves, publishes and restores private fields', async () => {
  expect(event.draft.data).toEqual(data)
  expect(offer.draft.sections[0]?.data).toEqual(data)
  const settings = await host.call<SiteSettings>('GET', '/settings')
  expect(settings.body.published?.data).toEqual(data)

  const path = `/items/${event.id}`
  const changed = { ...event.draft, data: { ...data, hiddenCode: 'secret-changed' } }
  await host.saveDraft(path, changed)
  const published = await host.publishDraft<Item>(path)
  expect(published.body.published?.data.hiddenCode).toBe('secret-changed')

  const revisions = await host.call<RevisionList>('GET', `${path}/revisions`)
  const first = revisions.body.rows.at(-1)!
  const revision = await host.call<ItemRevision>('GET', `${path}/revisions/${first.id}`)
  expect(revision.body.document.data).toEqual(data)
  const restored = await host.call<Item>(
    'POST',
    `${path}/revisions/${first.id}/restore?version=${published.body.version}`,
  )
  expect(restored.body.draft.data).toEqual(data)
})

test('a private field names items and filters the admin list, and is required to publish', async () => {
  const created = await create('keys', { name: { en: 'Venue' }, source: 'wordpress' })
  const path = `/items/${created.id}`
  const refused = await host.publishDraft(path)
  expect(refused.status).toBe(400)
  expect(refused.body).toMatchObject({ message: 'Keys: "Import key" is required.' })

  await host.saveDraft(path, {
    locales: {},
    data: { name: { en: 'Venue' }, importKey: 'wp-17', source: 'wordpress' },
  })
  const published = await host.publishDraft<Item>(path)
  expect(published).toMatchObject({ status: 200, body: { title: 'wp-17' } })

  await create('keys', { importKey: 'manual-1', source: 'manual' })
  const listed = await host.call<ItemPage>(
    'GET',
    '/collections/keys/items?filter=source:wordpress&search=wp-17',
  )
  expect(listed.body).toMatchObject({ total: 1, rows: [{ id: created.id, title: 'wp-17' }] })
  const list = await host.call<PublicItems>('GET', '/collections/keys', { as: null })
  expect(list.body.rows.map((row) => row.data)).toEqual([{ name: 'Venue' }])
})

test('a private field is the default order and a filter of the admin list only', async () => {
  const b = await publishItem('keys', { importKey: 'b', synced: true })
  const a = await publishItem('keys', { importKey: 'a' })
  const c = await publishItem('keys', { importKey: 'c', synced: true })
  const listed = async (query: string) => {
    const path = `/collections/keys/items?ids=${a.id},${b.id},${c.id}${query}`
    const { status, body } = await host.call<ItemPage>('GET', path)
    expect(status).toBe(200)
    return body.rows.map((row) => row.id)
  }
  expect(await listed('')).toEqual([a.id, b.id, c.id])
  expect(await listed('&sort=importKey:desc')).toEqual([c.id, b.id, a.id])
  expect(await listed('&filter=synced:true')).toEqual([b.id, c.id])

  const sorted = await host.call('GET', '/collections/keys?sort=importKey:asc', { as: null })
  expect(sorted.status).toBe(400)
})

test('a public search never matches a private value, in the title, the text or a list', async () => {
  const found = async (collection: string, text: string) => {
    const path = `/collections/${collection}?search=${encodeURIComponent(text)}`
    const { status, body } = await host.call<PublicItems>('GET', path, { as: null })
    expect(status).toBe(200)
    return body.rows.map((row) => row.id)
  }
  expect(await found('events', 'visible text')).toEqual([event.id])
  for (const text of ['secret', 'secret-body', 'secret-part', 'secret-note', inlineImage])
    expect(await found('events', text), text).toEqual([])

  const key = await publishItem('keys', {
    name: { en: 'Town hall' },
    importKey: 'private-title',
    manual: { en: '<p>Open manual</p>' },
    steps: [
      { id: target, data: { text: { en: '<p>Open step</p>' }, draft: { en: '<p>Shut</p>' } } },
    ],
  })
  expect(await found('keys', 'open manual step')).toEqual([key.id])
  for (const text of ['private-title', 'town', 'shut'])
    expect(await found('keys', text), text).toEqual([])
})
