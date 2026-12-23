import { expect, test } from 'vitest'
import { linkTarget } from '../src/admin/link-target.ts'
import {
  defineCms,
  fields,
  type Item,
  type ItemDocument,
  type Page,
  type PageDocument,
} from '../src/api.ts'

const definitions = defineCms({
  sections: {
    columns: {
      label: 'Columns',
      fields: {
        intro: fields.richText({ label: 'Intro' }),
        columns: fields.list({
          label: 'Columns',
          item: {
            text: fields.richText({ label: 'Text' }),
            note: fields.richText({ label: 'Note', private: true }),
          },
        }),
        outro: fields.richText({ label: 'Outro', localized: false }),
        memo: fields.richText({ label: 'Memo', private: true }),
        title: fields.text({ label: 'Title' }),
      },
    },
  },
  systemPages: {},
  collections: {
    posts: { label: 'Posts', routed: true, fields: { body: fields.richText({ label: 'Body' }) } },
  },
})
const locales = ['en', 'it']
const state = {
  id: 'x',
  title: '',
  path: '',
  locales,
  status: 'draft',
  updatedAt: '',
  publishedAt: null,
  version: 1,
  publishedRevisionId: null,
} as const
const at = (path: string, available = true) => ({
  path,
  available,
  seo: { title: '', description: '', image: null, noindex: false },
})
const page = (draft: PageDocument, published: PageDocument | null = null): Page => ({
  ...state,
  systemKey: null,
  noindex: false,
  restricted: false,
  draft,
  published,
})
const item = (draft: ItemDocument, published: ItemDocument | null = null): Item => ({
  ...state,
  collection: 'posts',
  draft,
  published,
})
const text = (html: string, hidden = false): PageDocument['sections'][number] => ({
  id: html,
  type: 'rich_text',
  data: { body: { en: html } },
  ...(hidden ? { hidden } : {}),
})

test('the headings of a page are those the public sees, in section and field order whatever order the data has', () => {
  const target = page({
    locales: { en: at('/prices') },
    sections: [
      {
        id: '1',
        type: 'columns',
        data: {
          title: { en: '<h2 id="title">Not rich text</h2>' },
          memo: { en: '<h2 id="memo">Private</h2>' },
          outro: '<h3 id="d">Fourth</h3>',
          columns: [
            {
              id: 'one',
              data: {
                note: { en: '<h2 id="note">Private</h2>' },
                text: { en: '<h3 id="b">Second</h3>' },
              },
            },
            { id: 'two', data: { text: { en: '<h2 id="c">Third &amp; <em>last</em></h2>' } } },
          ],
          intro: { en: '<p>word</p><h2 id="a">First</h2>' },
        },
      },
      text('<h2 id="hidden">Hidden</h2>', true),
      { id: '2', type: 'removed_type', data: { body: { en: '<h2 id="gone">Gone</h2>' } } },
      text('<h2 id="e">Fifth</h2><h2 id="blank"> </h2>'),
    ],
  })
  expect(linkTarget(definitions, locales, target, 'en')).toEqual({
    path: '/prices',
    headings: [
      { id: 'a', text: 'First' },
      { id: 'b', text: 'Second' },
      { id: 'c', text: 'Third & last' },
      { id: 'd', text: 'Fourth' },
      { id: 'e', text: 'Fifth' },
    ],
    hasHeadingsWithoutId: false,
  })
})

test('a heading without an id is left out and reported', () => {
  const target = page({
    locales: { en: at('/prices') },
    sections: [text('<h2>Old</h2><h3 id="new">New</h3>')],
  })
  expect(linkTarget(definitions, locales, target, 'en')).toEqual({
    path: '/prices',
    headings: [{ id: 'new', text: 'New' }],
    hasHeadingsWithoutId: true,
  })
})

test('a heading is offered only when a link to its id lands on it, not on an earlier one with the same id', () => {
  const target = page({
    locales: { en: at('/prices') },
    sections: [
      text('<h2 id="rates">First rates</h2><h2 id="fees"></h2>'),
      text('<h2 id="rates">Second rates</h2><h2 id="fees">Fees</h2><h2 id="terms">Terms</h2>'),
    ],
  })
  expect(linkTarget(definitions, locales, target, 'en')).toEqual({
    path: '/prices',
    headings: [
      { id: 'rates', text: 'First rates' },
      { id: 'terms', text: 'Terms' },
    ],
    hasHeadingsWithoutId: false,
  })
})

test('an item is read in the requested locale, a text it lacks there falling back to the default locale', () => {
  const body = { en: '<h2 id="where">Where</h2>', it: '<h2 id="dove">Dove</h2>' }
  const routes = { en: at('/news'), it: at('/notizie') }
  expect(linkTarget(definitions, locales, item({ locales: routes, data: { body } }), 'it')).toEqual(
    {
      path: '/it/notizie',
      headings: [{ id: 'dove', text: 'Dove' }],
      hasHeadingsWithoutId: false,
    },
  )
  const untranslated = item({ locales: routes, data: { body: { en: body.en } } })
  expect(linkTarget(definitions, locales, untranslated, 'it')?.headings).toEqual([
    { id: 'where', text: 'Where' },
  ])
})

test('a document published in the locale gives its published path and headings, else its draft ones', () => {
  const draft = {
    locales: { en: at('/next'), it: at('/prossimo') },
    data: { body: { en: '<h2 id="draft">Draft</h2>' } },
  }
  const live = {
    locales: { en: at('/live'), it: at('/vecchio', false) },
    data: { body: { en: '<h2 id="live">Live</h2>' } },
  }
  expect(linkTarget(definitions, locales, item(draft, live), 'en')).toEqual({
    path: '/live',
    headings: [{ id: 'live', text: 'Live' }],
    hasHeadingsWithoutId: false,
  })
  expect(linkTarget(definitions, locales, item(draft, live), 'it')).toEqual({
    path: '/it/prossimo',
    headings: [{ id: 'draft', text: 'Draft' }],
    hasHeadingsWithoutId: false,
  })
})
