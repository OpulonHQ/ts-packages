import { defineCms, fields, type PageTemplate, type SectionType } from '@opulonjs/cms/api'
import { expect, test } from 'vitest'
import { page, section, useCmsHost } from './helpers.ts'

const host = useCmsHost()
const imageId = '0b5e8f9e-2d4f-4c8e-9a51-7f0e3c1d2a4b'

test('a draft is validated and normalized against the host definitions', async () => {
  const { status, body } = await host.create(
    page({ en: '/about', it: '/chi-siamo' }, [
      section('hero', {
        title: { en: 'About us', it: 'Chi siamo', de: 'Über uns' },
        image: imageId,
        tone: 'dark',
        accent: '#ff8800',
        unknown: 'dropped',
      }),
      section('stats', { count: 12, visible: true, note: 'Plain' }),
    ]),
  )
  expect(status).toBe(200)
  expect(body.draft.sections.map((s) => s.data)).toEqual([
    // Locales outside the host's content locales and undeclared fields are dropped.
    { title: { en: 'About us', it: 'Chi siamo' }, image: imageId, tone: 'dark', accent: '#ff8800' },
    { count: 12, visible: true, note: 'Plain' },
  ])
  expect(Object.keys(body.draft.locales)).toEqual(['en', 'it'])
  expect(body.status).toBe('draft')
})

test.each([
  ['an unknown section type', section('carousel', {}), 'unknown type "carousel"'],
  ['a value of the wrong type', section('stats', { count: 'many' }), 'Section 1 (Stats)'],
  ['a number out of bounds', section('stats', { count: 5000 }), 'Section 1 (Stats)'],
  ['an option not offered', section('hero', { tone: 'neon' }), 'Section 1 (Hero)'],
  ['a custom field failing its schema', section('hero', { accent: 'red' }), 'Section 1 (Hero)'],
  ['a media field without a media id', section('hero', { image: 'x.png' }), 'Section 1 (Hero)'],
  ['text over its maximum length', section('hero', { title: { en: 'x'.repeat(121) } }), 'Hero'],
])('%s is refused with a message for the editor', async (_, bad, message) => {
  const { status, body } = await host.create(page({ en: `/bad-${crypto.randomUUID()}` }, [bad]))
  expect(status).toBe(400)
  expect(body).toMatchObject({ _tag: 'CmsInvalid', message: expect.stringContaining(message) })
})

test('paths are checked per locale and must be unique among pages', async () => {
  const invalid = await host.create(page({ en: 'About Us' }))
  expect(invalid.status).toBe(400)
  expect(invalid.body).toMatchObject({ message: expect.stringContaining('must start with "/"') })

  const missing = await host.create({
    locales: { en: { ...page({ en: '' }).locales.en!, available: true } },
    sections: [],
  })
  expect(missing.body).toMatchObject({ message: expect.stringContaining('needs a en path') })

  expect((await host.create(page({ en: '/team' }))).status).toBe(200)
  const taken = await host.create(page({ en: '/team' }))
  expect(taken.status).toBe(409)
  expect(taken.body).toMatchObject({ _tag: 'CmsConflict', reason: 'path_taken' })
  // The same path in another locale is a different URL.
  expect((await host.create(page({ en: '/staff', it: '/team' }))).status).toBe(200)
})

test('system pages exist from the start, can be edited, but not deleted', async () => {
  const { body } = await host.call<{
    rows: Array<{ id: string; systemKey: string | null; title: string; path: string }>
  }>('GET', '/pages')
  const home = body.rows.find((r) => r.systemKey === 'home')!
  expect(home).toMatchObject({ title: 'Homepage', path: '/' })
  expect(body.rows.find((r) => r.systemKey === 'contact')).toMatchObject({ path: '/contact' })

  const edited = await host.save(
    home.id,
    page({ en: '/' }, [section('rich_text', { body: { en: '<p>Hi</p>' } })]),
  )
  expect(edited.status).toBe(200)
  const deleted = await host.call('DELETE', `/pages/${home.id}`)
  expect(deleted.status).toBe(409)
  expect(deleted.body).toMatchObject({ reason: 'system_page' })

  const own = (await host.create(page({ en: '/temporary' }))).body
  expect((await host.call('DELETE', `/pages/${own.id}`)).status).toBe(204)
  expect((await host.call('GET', `/pages/${own.id}`)).status).toBe(404)
})

test('definition keys must be valid identifiers', () => {
  expect(() =>
    defineCms({ sections: { 'Hero Block': { label: 'x', fields: {} } }, systemPages: {} }),
  ).toThrow('"Hero Block" is not a valid key')
})

test('references must name a defined collection; title fields must be fields', () => {
  expect(() =>
    defineCms({
      sections: {},
      systemPages: {},
      collections: {
        posts: {
          label: 'Posts',
          fields: { tags: fields.reference({ label: 'Tags', collection: 'tags' }) },
        },
      },
    }),
  ).toThrow('field "tags" of collection "posts" references the unknown collection "tags"')
  expect(() =>
    defineCms({
      sections: {},
      systemPages: {},
      collections: { team: { label: 'Team', titleField: 'name', fields: {} } },
    }),
  ).toThrow('the title field "name" of collection "team" is not a field')
})

test('list filters must name reference, select or boolean fields of their collection', () => {
  const team = (filters: ReadonlyArray<string>) =>
    defineCms({
      sections: {},
      systemPages: {},
      collections: {
        team: {
          label: 'Team',
          filters,
          fields: {
            name: fields.text({ label: 'Name' }),
            role: fields.select({
              label: 'Role',
              options: [{ value: 'partner', label: 'Partner' }],
            }),
            mentor: fields.reference({ label: 'Mentor', collection: 'team' }),
            active: fields.boolean({ label: 'Active' }),
          },
        },
      },
    })
  const all = ['role', 'mentor', 'active']
  expect(team(all).collections.team.filters).toEqual(all)
  expect(() => team(['name'])).toThrow(
    'the filter "name" of collection "team" is not a reference, select or boolean field',
  )
  expect(() => team(['office'])).toThrow(
    'the filter "office" of collection "team" is not a reference, select or boolean field',
  )
})

const textField = (field: ReturnType<typeof fields.text>) => ({
  label: 'Rooms',
  fields: { key: field },
})

test('only a field of a collection itself can be unique', () => {
  const unique = textField(fields.text({ label: 'Key', unique: true }))
  const inList = {
    label: 'Rooms',
    fields: { rooms: fields.list({ label: 'Rooms', item: unique.fields }) },
  }
  const base = { sections: {}, systemPages: {} }
  const rule = "cannot be unique; only a collection's own text field can."
  const cms = defineCms({ ...base, collections: { rooms: unique } })
  expect(cms.collections.rooms.fields.key.unique).toBe(true)
  expect(() =>
    defineCms({ ...base, sections: { rooms: unique }, collections: { rooms: unique } }),
  ).toThrow(`field "key" of section type "rooms" ${rule}`)
  expect(() => defineCms({ ...base, settings: unique.fields })).toThrow(
    `field "key" of site settings ${rule}`,
  )
  expect(() => defineCms({ ...base, collections: { rooms: inList } })).toThrow(
    `field "rooms.key" of collection "rooms" ${rule}`,
  )
})

test('a template cannot prefill a value that breaks its pattern', () => {
  const pattern = { regex: /[a-z]+/, message: 'Use lowercase letters.' }
  const rooms = textField(fields.text({ label: 'Key', localized: false, pattern }))
  const template = (key: string) =>
    defineCms({
      sections: { rooms },
      systemPages: {},
      templates: { tour: { label: 'Tour', sections: [{ type: 'rooms', data: { key } }] } },
    })
  expect(template('attic').templates.tour?.sections).toHaveLength(1)
  expect(() => template('Attic')).toThrow(
    'template "tour", section 1 ("rooms") field "key" does not match its pattern.',
  )
})

test('a default sort must name a sortable field of its collection and a direction', () => {
  const team = (defaultSort: string) =>
    defineCms({
      sections: {},
      systemPages: {},
      collections: {
        team: {
          label: 'Team',
          defaultSort: defaultSort as 'position:asc',
          fields: {
            name: fields.text({ label: 'Name' }),
            position: fields.number({ label: 'Position' }),
            active: fields.boolean({ label: 'Active' }),
          },
        },
      },
    })
  expect(team('position:desc').collections.team.defaultSort).toBe('position:desc')
  for (const sort of ['office:asc', 'name:asc', 'active:asc', 'position', 'position:up'])
    expect(() => team(sort)).toThrow(
      `the default sort "${sort}" of collection "team" must be "<field>:asc" or "<field>:desc" with a text, number, select or custom field that is not localized`,
    )
})

const hostSections: Record<string, SectionType> = {
  hero: { label: 'Hero', fields: { title: fields.text({ label: 'Title', maxLength: 20 }) } },
  cta: {
    label: 'Call to action',
    fields: {
      link: fields.link({ label: 'Link' }),
      links: fields.link({ label: 'Links', localized: true }),
    },
  },
}
const templated = (sections: PageTemplate['sections']) =>
  defineCms({
    sections: hostSections,
    systemPages: { home: { label: 'Home', paths: { en: '/' } } },
    templates: { landing: { label: 'Landing', sections } },
  })

test('templates prefill sections in the stored shape and are kept on the definitions', () => {
  const sections = [
    { type: 'hero', data: { title: { en: 'Welcome' } } },
    { type: 'rich_text', data: { body: { en: '<p>Hi</p>' } } },
    { type: 'hero' },
    {
      type: 'cta',
      data: {
        link: { type: 'system', key: 'home' },
        links: { en: { type: 'url', url: 'https://example.com' }, sk: null },
      },
    },
    ...Array.from({ length: 196 }, () => ({ type: 'hero' })),
  ]
  expect(templated(sections).templates).toEqual({ landing: { label: 'Landing', sections } })
  expect(defineCms({ sections: {}, systemPages: {} }).templates).toEqual({})
})

test.each([
  [
    'an unknown section type',
    [{ type: 'carousel' }],
    'template "landing", section 1 names the unknown section type "carousel"',
  ],
  [
    'data failing a field schema',
    [{ type: 'hero', data: { title: { en: 'x'.repeat(21) } } }],
    'template "landing", section 1 ("hero") has invalid data',
  ],
  [
    'a localized field holding a plain value',
    [{ type: 'rich_text' }, { type: 'hero', data: { title: 'Welcome' } }],
    'template "landing", section 2 ("hero") has invalid data',
  ],
  [
    'a field the section type does not have',
    [{ type: 'hero', data: { subtitle: { en: 'Hi' } } }],
    'template "landing", section 1 ("hero") has invalid data',
  ],
  [
    'more sections than a page holds',
    Array.from({ length: 201 }, () => ({ type: 'hero' })),
    'template "landing" has 201 sections; a page holds at most 200',
  ],
  [
    'a URL link without an allowed prefix',
    [{ type: 'cta', data: { link: { type: 'url', url: 'javascript:alert(1)' } } }],
    'template "landing", section 1 ("cta") field "link": The link URL "javascript:alert(1)" must start with',
  ],
  [
    'a link to an unknown system page',
    [{ type: 'rich_text' }, { type: 'cta', data: { link: { type: 'system', key: 'blog' } } }],
    'template "landing", section 2 ("cta") field "link": The link points at the unknown system page "blog".',
  ],
  [
    'a localized page link whose id is not a uuid',
    [{ type: 'cta', data: { links: { en: { type: 'page', id: 'about' } } } }],
    'template "landing", section 1 ("cta") field "links": The link points at no page.',
  ],
])('a template with %s fails composition', (_, sections, message) => {
  expect(() => templated(sections)).toThrow(message)
})

test('template keys must be valid identifiers', () => {
  expect(() =>
    defineCms({
      sections: {},
      systemPages: {},
      templates: { 'Landing Page': { label: 'Landing', sections: [] } },
    }),
  ).toThrow('"Landing Page" is not a valid key')
})

test('a rich text field carries the extra formats the host turns on', () => {
  expect(fields.richText({ label: 'Body', formats: ['highlight'] }).formats).toEqual(['highlight'])
  expect(fields.richText({ label: 'Body' })).not.toHaveProperty('formats')
})

test('the built-in rich text section has the formats the host passes, and none without', () => {
  const body = (definitions: ReturnType<typeof defineCms>) =>
    definitions.sections.rich_text.fields.body
  expect(
    body(defineCms({ sections: {}, systemPages: {}, richTextFormats: ['highlight'] })).formats,
  ).toEqual(['highlight'])
  expect(body(defineCms({ sections: {}, systemPages: {} }))).not.toHaveProperty('formats')
})

const primary = { name: 'primary', label: 'Primary', preview: '#0f766e' }

test('a rich text field carries the colours of its formats as the host wrote them', () => {
  const formats = [
    { format: 'textColor', colors: [primary] },
    { format: 'highlight', colors: [primary] },
  ] as const
  expect(fields.richText({ label: 'Body', formats }).formats).toEqual(formats)
  expect(
    defineCms({ sections: {}, systemPages: {}, richTextFormats: formats }).sections.rich_text.fields
      .body.formats,
  ).toEqual(formats)
})

test.each<[string, Parameters<typeof fields.richText>[0]['formats'], string]>([
  [
    'a colour name with a capital',
    [{ format: 'textColor', colors: [{ ...primary, name: 'Primary' }] }],
    'has the colour name "Primary" in textColor',
  ],
  [
    'a colour value as a name',
    [{ format: 'highlight', colors: [{ ...primary, name: '#f00' }] }],
    'has the colour name "#f00" in highlight',
  ],
  [
    'a colour named twice in one list',
    [{ format: 'textColor', colors: [primary, primary] }],
    'names the colour "primary" twice in textColor',
  ],
  [
    'a format named twice',
    ['highlight', { format: 'highlight', colors: [primary] }],
    'turns on highlight twice',
  ],
])('rich text formats with %s fail at definition load', (_, formats, message) => {
  expect(() => fields.richText({ label: 'Body', formats })).toThrow(
    `cms definitions: the rich text "Body" ${message}`,
  )
  expect(() => defineCms({ sections: {}, systemPages: {}, richTextFormats: formats })).toThrow(
    `cms definitions: the rich text "Text" ${message}`,
  )
})

test('a colour format without colours does not compile and fails at definition load', () => {
  expect(() =>
    fields.richText({
      label: 'Body',
      // @ts-expect-error: a colour format names at least one colour
      formats: [{ format: 'textColor', colors: [] }],
    }),
  ).toThrow('cms definitions: the rich text "Body" names no colours for textColor')
})
