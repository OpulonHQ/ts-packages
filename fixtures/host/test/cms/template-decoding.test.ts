import { defineCms, fields, Link, type PageTemplate } from '@opulonjs/cms/api'
import { cms } from '@opulonjs/cms/server'
import { composeServer, core } from '@opulonjs/core'
import { emails } from '@opulonjs/emails/server'
import { media } from '@opulonjs/media/server'
import { users } from '@opulonjs/users/server'
import { Schema, SchemaTransformation } from 'effect'
import { expect, test } from 'vitest'
import { contentLocales } from '../../cms/definitions.ts'
import { page, section, useCmsHost } from './helpers.ts'

const renamed: Record<string, string> = { contact: 'about', about: 'company' }
const renamedLink = Link.pipe(
  Schema.decode(
    SchemaTransformation.transform<Link, Link>({
      decode: (link) =>
        link.type === 'system' ? { ...link, key: renamed[link.key] ?? link.key } : link,
      encode: (link) => link,
    }),
  ),
)
const lowercase = Schema.String.pipe(
  Schema.decode(
    SchemaTransformation.transform<string, string>({
      decode: (value) => value.toLowerCase(),
      encode: (value) => value,
    }),
  ),
)
const pattern = { regex: /[a-z]+/, message: 'Use lowercase letters.' }
const link = { ...fields.link({ label: 'Link' }), schema: renamedLink }

const defined = (templates: Record<string, PageTemplate<'cta'>> = {}) =>
  defineCms({
    sections: {
      cta: {
        label: 'Call to action',
        fields: {
          link,
          links: { ...link, localized: true },
          cards: fields.list({ label: 'Cards', item: { link } }),
          key: { ...fields.text({ label: 'Key', localized: false, pattern }), schema: lowercase },
        },
      },
    },
    systemPages: { about: { label: 'About', paths: { en: '/about', it: '/chi-siamo' } } },
    templates,
  })

const host = useCmsHost(
  composeServer({
    modules: [
      core(),
      emails({ from: 'Test <noreply@example.test>', brand: { name: 'Test' } }),
      users(),
      media({ widths: [320] }),
      cms({ definitions: defined() }),
    ],
    contentLocales,
  }),
)

const template = (data: Record<string, unknown>) =>
  defined({ landing: { label: 'Landing', sections: [{ type: 'cta', data }] } })
const create = (data: Record<string, unknown>) =>
  host.create(page({ en: `/page-${crypto.randomUUID()}` }, [section('cta', data)]))
const to = (key: string) => ({ type: 'system', key })
const cards = (key: string) => [{ id: crypto.randomUUID(), data: { link: to(key) } }]

test.each([
  ['a link', { link: to('about') }, 'field "link"'],
  ['a localized link', { links: { en: to('about') } }, 'field "links"'],
  ['a list item link', { cards: cards('about') }, '"Cards", item 1: field "link"'],
])(
  'a template with %s that its schema decodes to an unknown page fails composition, as creation does',
  async (_, data, where) => {
    const problem = 'The link points at the unknown system page "company".'
    expect(await create(data)).toMatchObject({
      status: 400,
      body: { message: expect.stringContaining(problem) },
    })
    expect(() => template(data)).toThrow(
      `template "landing", section 1 ("cta") ${where}: ${problem}`,
    )
  },
)

test.each([
  ['a link', { link: to('contact') }],
  ['a text value', { key: 'Attic' }],
])(
  'a template with %s that is valid once decoded composes, as creation accepts it',
  async (_, data) => {
    expect((await create(data)).status).toBe(200)
    expect(() => template(data)).not.toThrow()
  },
)
