# @opulonjs/cms

## Keep a section type next to its component

A section type's fields are registered once, in `defineCms({ sections })`. The admin builds the
section's form from them and the server validates against them, so there is no second
registration in the component. To keep the two in one place, export the `SectionType` object
from a file next to the component and import it into your definitions:

```ts
// site/sections/hero.ts
import { fields, type SectionType } from '@opulonjs/cms/api'

export const hero = {
  label: { en: 'Hero', sk: 'Úvodný blok' },
  fields: {
    title: fields.text({ label: 'Title', required: true }),
    tone: fields.select({ label: 'Tone', options: [{ value: 'dark', label: 'Dark' }] }),
  },
} satisfies SectionType
```

```ts
// cms/definitions.ts
import { defineCms } from '@opulonjs/cms/api'
import { hero } from '../site/sections/hero.ts'

export const definitions = defineCms({ sections: { hero }, systemPages: {} })
```

`Hero.vue` sits next to `hero.ts` and receives the localized data as its `data` prop.

## Repeat items in a list field

`fields.list` holds repeated items, each with its own fields. Use it in a section type, a
collection or the site settings, for cards, FAQ entries, steps or testimonials:

```ts
cards: {
  label: 'Cards',
  fields: {
    cards: fields.list({
      label: 'Cards',
      min: 1,
      max: 6,
      item: {
        title: fields.text({ label: 'Title', required: true }),
        image: fields.media({ label: 'Image', accept: 'image' }),
        link: fields.link({ label: 'Link' }),
      },
    }),
  },
}
```

An item holds any field kind except a list, and each item field is localized or not, as at the
top level. Editors add, remove and reorder items with buttons or by dragging the grip. A save
refuses more than `max` items (100 when unset). Publishing needs at least `min` items and every
item's required fields, in each available locale or in the default one.

A list is stored as `[{ id, data }]` in the editor's order; `data` is stored like a section's
data, so a localized item field holds `{ [locale]: value }`. The server keeps each item's id
across saves, reorders and revisions. The Read API returns `[{ id, data }]` in one locale, with
media and links inside items resolved like top-level ones. A page preview (the preview endpoint
and the live preview) gives sections the same shape.

`SectionData` types a section component's `data` prop from the definitions, list items included:

```vue
<script setup lang="ts">
import type { SectionData } from '@opulonjs/cms/site'
import type { definitions } from '../../cms/definitions.ts'

defineProps<{ data: SectionData<typeof definitions, 'cards'> }>()
</script>

<template>
  <ul>
    <li v-for="card in data.cards" :key="card.id">
      <a :href="card.data.link?.href ?? undefined">{{ card.data.title }}</a>
    </li>
  </ul>
</template>
```

`PublicDataOf<typeof definitions.collections.posts>` does the same for a collection's data.

## Check a text field's format and keep it unique

A text field takes any text up to `maxLength`. Set `pattern` when its values have a format, and
`unique` when no two items of a collection may share one. A booking topic's URL key needs both:

```ts
collections: {
  topics: {
    label: { en: 'Topics', sk: 'Témy' },
    fields: {
      name: fields.text({ label: { en: 'Name', sk: 'Názov' }, required: true }),
      key: fields.text({
        label: { en: 'URL key', sk: 'Kľúč v URL' },
        localized: false,
        pattern: {
          regex: /[a-z0-9]+(?:-[a-z0-9]+)*/,
          message: {
            en: 'Use lowercase letters, digits and dashes.',
            sk: 'Použite malé písmená, číslice a pomlčky.',
          },
        },
        unique: true,
      }),
    },
  },
}
```

The server checks both when an item is created, saved, restored from a revision or published. An
editor who types `Child Custody` reads "URL key: Use lowercase letters, digits and dashes." above
the form, in the admin's language. A key another topic has gives "URL key: Another item already has
this value." Nothing is saved, and what they typed stays on screen.

**`pattern`** works for a text field anywhere: a section type, a collection, the site settings and
the items of a list field. The whole value must match, so the regex needs no `^` and `$`. `message`
is yours to write, because only you know what the format is.

**`unique`** works only for a collection's own text field; `defineCms` refuses it elsewhere. A value
is taken while another item holds it in its draft or its published version. A localized field is
unique per language. The comparison is exact: `Visa` and `visa` differ. Of two saves at the same
moment, one is refused.

Neither checks an empty value; add `required` to demand one on publish.

The Admin API refuses a broken pattern with 400 `CmsInvalid`, `reason: 'pattern'`, and a taken value
with 409 `CmsConflict`, `reason: 'value_taken'`. Both carry the refused `field`: its label and, where
they apply, its language, list item and section.

**Adding a rule to a field that has values.** Stored values that break the rule stay readable and
published. The next save or publish of such an item is refused until its value is fixed, whatever
else the editor changed.

## Filter a collection's admin list

Name the reference, select and boolean fields editors filter a collection's list by:

```ts
collections: {
  posts: {
    label: 'Posts',
    filters: ['categories'],
    fields: {
      title: fields.text({ label: 'Title' }),
      categories: fields.reference({ label: 'Categories', collection: 'categories', many: true }),
    },
  },
}
```

The Collections screen shows one filter per named field above the table: a select offers its
options, a reference the first 100 items of its collection by title, a boolean Yes and No. A list
matches the items whose draft holds the chosen value (a many reference: among its items). An item
without a value for a boolean counts as No. The Admin API takes the same filter as
`GET /collections/posts/items?filter=categories:<item id>`, or `filter=<field>:true` and
`filter=<field>:false` for a boolean. It is repeatable, and answers 400 for a field `filters` does
not name.

## Open a collection's admin list in your own order

A collection's list opens with the latest update first. Set `defaultSort` to open it in the order
of one of its fields, for example booking topics by position:

```ts
collections: {
  topics: {
    label: 'Topics',
    defaultSort: 'position:asc',
    fields: {
      name: fields.text({ label: 'Name' }),
      position: fields.number({ label: 'Position' }),
    },
  },
}
```

The value is `<field>:asc` or `<field>:desc`, with the same fields and order rules as
[a public list](#sort-a-public-list-by-a-field), but the values come from the draft. `defineCms`
refuses any other field. A click on a column header sorts by that column instead.

`GET /collections/topics/items` in the Admin API uses the same default when the request has no
`sort`. It also takes `sort=position:asc` and `sort=position:desc`, for the `defaultSort` field
only. `direction` applies to the `title`, `path`, `status` and `updatedAt` sorts. The option does
not change the public list.

## Sort a public list by a field

`collection()` orders a list by publish time, `newest` first or `oldest` first. Every publish sets
that time, so an old article moves to the top when an editor fixes a typo in it. To keep the
order, give the collection its own date field and sort by it:

```ts
collections: {
  posts: {
    label: 'Posts',
    fields: {
      title: fields.text({ label: 'Title' }),
      date: fields.text({ label: 'Date', localized: false, required: true }),
    },
  },
}
```

```ts
const news = await cms.collection('posts', { sort: 'date:desc', perPage: 10 })
```

The Read API takes the same value: `GET /api/cms/collections/posts?sort=date:desc`. An import that
fills the field keeps the original order, whatever order it publishes the items in.

There is no date field kind. Store an ISO date (`2024-03-09`) in a text or custom field, in one
format for the whole collection: ISO dates sort by time as text.

`sort=<field>:asc` and `sort=<field>:desc` work for a text, number, select or custom field that is
not localized. Text fields are localized by default, so set `localized: false`. The order follows
these rules:

- Values come from the published item, not its draft.
- Numbers sort by value. Text sorts by character code, so `Z` comes before `a`. A select sorts by
  its stored value, not its label.
- A custom field sorts when it holds a string or a number. Numbers come before strings in
  ascending and descending order.
- Items without a value come last in both directions. Items with the same value sort by publish
  time in the list's direction.

An unknown field, or one that cannot be sorted by, answers 400.

## List a collection across languages

`collection()` lists the items that the requested locale offers. An Italian booking page that also
offers consultants with only an English page needs the others too. Add `locales: 'all'` to list
every published item that at least one content locale offers:

```ts
const { rows } = await cms.collection('people', { locale: 'it', locales: 'all', perPage: 100 })
```

The Read API takes the same value: `GET /api/cms/collections/people?locale=it&locales=all`. Each
row then has `alternates`, the content locales that offer the item, with its public path in each:

```json
{
  "path": null,
  "alternates": [{ "locale": "en", "path": "/people/ann-smith" }],
  "data": { "name": "Ann Smith" }
}
```

To find a person by the slug of either language, look through the paths of the same answer:

```ts
const bySlug = (slug: string) =>
  rows.find((row) => row.alternates?.some((a) => a.path?.endsWith(`/${slug}`)))
```

A slug is unique only within one language and folder, so two people can share one across languages.
When you know the whole public path, compare `a.path === path` instead.

- `path` stays the path in the requested locale, and is `null` when that locale does not offer the
  item.
- `data` holds one language. An item that the requested locale does not offer has the data of the
  default locale. If the default locale does not offer it either, it has the data of the first
  content locale that does. Media texts and links are in that language too.
- In a collection that is not routed, `path` is `null` in every alternate.
- `sort`, `ref`, `ids` and paging work as without the option, and `total` counts every listed item.

## Search a collection

Add `search` to list only the items whose title or text holds every word of a visitor's query:

```ts
const { rows, total } = await cms.collection('posts', {
  locale: 'it',
  search: 'contratto lavoro',
  perPage: 10,
})
```

The Read API takes the same value:
`GET /api/cms/collections/posts?locale=it&search=contratto+lavoro`. The rows, `total`, paging and
caching are those of the list without `search`, and only published items are found.

- The title is the collection's `titleField`, else its first text field. The text is every rich
  text field, also inside a list field. Other fields are not searched, and a private field never is,
  not even as the title.
- Case does not matter, and a word also matches inside a longer one: `lease` finds "Release". Accents
  do matter: `caffe` does not find "caffè".
- The text is what a reader sees. HTML tags, link addresses and image descriptions do not match.
- Items with more of the words in the title come first. Items with equally many follow `sort`, newest
  first by default.
- Each field is searched in the requested locale, or in the default locale when it has no value there.
  With `locales: 'all'`, an item is searched in the language its row shows.
- A search holds 1 to 10 different words in at most 200 characters. Anything else, a blank search
  included, answers 400, so do not send the request while the visitor's search box is empty.

There is no search index. A search that is not cached reads the text of every published item the
locale offers. `ids` and `ref` narrow the items first.

## Keep a field private

Every field is public by default: anyone can read its published value through the Read API. Set
`private: true` on a field only editors and imports may read:

```ts
collections: {
  venues: {
    label: 'Venues',
    fields: {
      name: fields.text({ label: 'Name', required: true }),
      importKey: fields.text({
        label: 'Import key',
        help: 'The id of this venue in the old system.',
        localized: false,
        private: true,
      }),
    },
  },
}
```

The import writes `importKey` through the Admin API and reads it back there to find the item it
created last time. The public list of venues holds `name` only.

`private` works for every field kind, in a section type, a collection, the site settings and the
items of a list field. A private `fields.list` is left out as a whole.

**Who can read it.** Signed-in editors with the cms permission for that content, in the admin and
through the Admin API. Its value is also in drafts, revisions and the database. The public site
cannot: the Read API and the page, item and settings previews drop the field before they resolve
media, links and images. For a visitor the field does not exist:

- No answer holds its name or value, and no cache tag comes from it.
- `sort` by it answers 400, as for an unknown field, and `ref` and `search` do not match it.
- `SectionData` and `PublicDataOf` leave it out, so a component that reads it fails typecheck. Write
  `private: true` in the definition: a value TypeScript only knows as `boolean` keeps the field in
  the type.

**What it does not hide.** The admin's JavaScript holds your definitions, so anyone who downloads
it can read a private field's name, label and options, and any value a page template prefills it
with. Never put a secret in those. A media file
has a public URL, so a private media field hides which file it is, not the file. A value
that must reach some visitors, such as a price behind a code, needs a route of your own that
checks the visitor.

In the admin the field shows "Not public" next to its label and otherwise works like any other:
`required` still blocks publishing, and it can be the `titleField`, the `defaultSort` or one of the
`filters`, which only the admin uses. A private title also names the item in the audit log.

**Making a public field private.** Deploying the change does not purge answers that are already
cached. They keep the old value for up to an hour. To remove it sooner, publish each affected page,
item or the site settings again, which purges their answers. Copies that visitors, search engines
or other caches already took stay out of reach, so replace a value that must stay secret.

## Turn on extra rich text formats

A rich text field offers bold, italic, underline, strikethrough, links, lists, two heading levels
and quotes. `formats` turns on extra formats for one field. Three ship: `highlight`, `textColor` and
`image` (see [Put images in rich text](#put-images-in-rich-text)).

A link can open in a new tab: the editor's link popover has an "Open in new tab" switch. Such a
link is stored as `<a target="_blank" rel="noopener noreferrer" href="...">`; any other `target`
and any `rel` sent with the HTML are dropped on Save. Render the stored HTML as it is.

```ts
import { fields, type RichTextColor } from '@opulonjs/cms/api'

const brand = [
  { name: 'primary', label: { en: 'Primary', it: 'Primario' }, preview: '#1d3557' },
  { name: 'secondary', label: { en: 'Secondary', it: 'Secondario' }, preview: '#b08d57' },
] as const satisfies readonly [RichTextColor, ...RichTextColor[]]

body: fields.richText({
  label: 'Body',
  formats: [
    { format: 'textColor', colors: brand },
    { format: 'highlight', colors: brand },
  ],
})
teaser: fields.richText({ label: 'Teaser', formats: ['highlight'] })
```

| Entry                             | Toolbar                           | Stored HTML                |
| --------------------------------- | --------------------------------- | -------------------------- |
| `'highlight'`                     | a Highlight toggle                | `<mark>`                   |
| `{ format: 'highlight', colors }` | Highlight, with a list of colours | `<mark data-color="name">` |
| `{ format: 'textColor', colors }` | Text colour, with a list          | `<span data-color="name">` |

The buttons come after Strikethrough, in the order of `formats`. A colour button opens a list of
the colours by `label`, each with a swatch, and a Remove colour action. Text colour and highlight
combine on the same text. Text colour has no form without colours, and a colour list holds at
least one colour.

A colour has three parts. `name` is what the HTML stores, so it is limited to `[a-z][a-z0-9-]*`.
`label` is the text in the toolbar. `preview` is a CSS colour that only the admin uses, for the
swatch and for the text inside the editing area. It is never stored and never reaches the public
site. To give highlight a tint and text a solid colour, pass each format its own list.
`fields.richText` and `defineCms` throw when the definitions load for a name outside the pattern,
a name repeated in one list, or a format named twice in one field.

Save stores the tag with `data-color` and nothing else: no `style`, no `class`, no colour value.
A name the field does not allow drops the tag and keeps its text. So does a `<span>` without a
name. A bare `<mark>` stays valid in a field that names highlight colours, so highlights saved
before the colours were added survive. The editor cannot create a new bare one there. A field
without a format has no button for it and drops its tag on Save. A rich text field inside a list
item follows its own `formats`. The built-in `rich_text` section takes its formats from
`defineCms`:

```ts
defineCms({ richTextFormats: [{ format: 'highlight', colors: brand }], sections, systemPages })
```

The package ships no CSS for `mark` or `span`. The public site maps each name to its own token:

```css
span[data-color='primary'] {
  color: var(--color-primary-700);
}
mark[data-color='primary'] {
  background: var(--color-primary-100);
}
mark {
  background: var(--color-highlight);
}
```

An unstyled `mark` shows the browser's default yellow. Removing a format or a colour name from a
field does not clean stored content. The tag stays until that value is next saved, and that save
drops it.

## Put images in rich text

Turn on the `image` format for a field, or for the built-in `rich_text` section:

```ts
body: fields.richText({ label: 'Body', formats: ['image'] })

defineCms({ richTextFormats: ['image'], sections, systemPages })
```

The toolbar gets an Image button that opens the media library. The picked image is a block of its
own in the text. To remove it, select it and press Delete or Backspace. An editor needs
`media.view` to pick and see images.

The stored HTML names the media item and nothing else:

```html
<img data-media="0b8f6c1e-5a3d-4c2b-9e7f-1a2b3c4d5e6f" />
```

An import writes this tag through the Admin API, between paragraphs, after it uploads the file.
Save drops an `<img>` whose `data-media` is not a media id, and every other attribute.

The Read API and the page and item previews answer the tag with `src`, `srcset`, `width`, `height`
and the media item's alt text in the requested locale. The answer carries the item's `media:<id>`
cache tag, so a replaced file or a new alt text refreshes the page. An image whose media item is
gone is left out. `settings` previews keep the stored tag.

The package ships no CSS for the image. Keep a wide one inside its column:

```css
.cms-rich-text img {
  max-width: 100%;
  height: auto;
}
```

## Link to a heading

Every `h2` and `h3` of a rich text field has a stable `id`. The editor writes it when the heading
is created and keeps it when the heading is reworded, so a link to it survives. A heading saved
before this has no `id` until an editor next changes its field, picks it as a link target, or copies
its address. Until then it renders as it did.

The link dialog lists the headings of the text being edited. Picking one stores `href="#<id>"`.
`CmsRichText` and any `v-html` of the field output the stored `id`, so the link scrolls to the
heading with no host code. Under a sticky header, offset the target in CSS:

```css
.cms-rich-text :is(h2, h3) {
  scroll-margin-top: 5rem;
}
```

To link to another page or item, search for it in the link dialog under "Find a page or item". The
search covers the pages and the items of routed collections that are available in the content
language being edited, by title and path, and shows only what the editor may view. Picking a result
fills in its public path and lists its headings; picking a heading adds `#<id>`. Apply stores the
address in the field. While the target is published in that language, the path and the headings are
the published ones, else the draft's. Hidden sections and private fields are left out. A heading
that has no `id` yet cannot be linked to, and the dialog says so. A heading that
shares its `id` with an earlier one on the page is not listed, because a browser opens the earlier one.

The link holds an address, not a reference. When the target's published path changes, the redirect
that publishing adds sends visitors on, and browsers keep the `#<id>`. A deleted target leaves a
broken link.

The copy button next to a heading of the text being edited copies the same kind of address, to
paste elsewhere: the published path while the document is published in that language, else the path
in the form, followed by `#<id>`. The text of a document without a path, such as the site settings,
gives `#<id>` alone. A heading that had no `id` gets one, so save and publish its document as well.

Save keeps an `id` only on `h2` and `h3`, only when it is 1 to 64 letters, digits, `-` or `_`,
and only the first time it appears in the field value. Any other `id` is dropped. Content written
through the API can carry its own ids under the same rule. Ids are unique per field value, not per
page: two rich text fields on one page can hold the same imported id.

## Publish in some languages

A page or item is published in the content locales its `locales[<locale>].available` holds. The
editors show them as one Languages control, a checkbox per content locale. A routed document
needs a path in each locale it is available in; an unrouted item is available in a locale its
document does not name, and the Read API's `collection()` lists it only in its available locales.

Admin lists show each row in its list locale: the default locale when available there, else the
first available one, so the title and the public path (`/it/contatti`) are that locale's. Rows
carry `locales`, the available ones, and `GET /collections/:collection/items?availableIn=it`
lists the items available in Italian. With `?locale=it`, both `GET /pages` and the item list give the
titles and paths of the rows available in Italian in Italian, and the item list searches and sorts by
them. The other rows stay in their list locale.

The lists of pages and of every collection filter by status, and those of pages and routed
collections by whether a document is hidden from search engines: its draft has "Hide from search
engines" on in at least one locale it is available in. The item list takes both as
`?status=draft` (or `published`, `changed`) and `?noindex=true` (or `false`). `GET /pages` answers
every page; its rows carry `status` and `noindex`.

Publishing needs each required localized field filled in every available locale, or in the
default locale, which the Read API falls back to.

## Hide untranslated menu entries

A menu entry without a label in the requested locale answers with the default locale's label.
Each entry, nested ones included, says which one it got: `translated` is `true` when `label` is
in the requested locale and `false` when it is the default locale's. The public site answer and
the menu preview both carry it.

The Read API keeps untranslated entries, so a site that does not want them filters its menu:

```ts
import type { ResolvedMenuItem } from '@opulonjs/cms/api'
import { menu } from '@opulonjs/cms/site'

const translatedOnly = (items: ReadonlyArray<ResolvedMenuItem>): Array<ResolvedMenuItem> =>
  items
    .filter((item) => item.translated)
    .map((item) => ({ ...item, children: translatedOnly(item.children) }))

const entries = translatedOnly(menu(site, 'main'))
```

This also drops the children of an untranslated entry, translated or not.

## Live preview

The page editor can show the host site's page in a frame and update it as the editor types,
before anything is saved. The admin sends the unsaved draft to `POST /pages/:id/preview`, which
renders it as `GET /pages/:id/preview` renders the saved one, and posts the answer to the frame.
When that request fails, the pane says so and the frame keeps the last draft it got.

1. In the admin, tell `cmsAdmin` where a page's preview lives. The URL is absolute or relative to
   the admin; the admin posts only to its origin and accepts messages only from it.

   ```ts
   cmsAdmin({
     definitions,
     preview: {
       url: ({ id, path, locale }) =>
         `https://www.example.com${path}?preview=${id}&locale=${locale}`,
     },
   })
   ```

   Without `preview` the editor shows the section list and the inputs only. `path` is the saved
   path of that locale, so typing a new path does not reload the frame.

2. On the site's preview route, read the draft as today and pass it through `useCmsLivePreview`
   in the component that renders `CmsSections` (or a parent of it):

   ```vue
   <script setup lang="ts">
   import { CmsSections, useCmsLivePreview } from '@opulonjs/cms/site'

   const { data } = await useAsyncData(() => cms.previewPage(id, locale))
   const preview = useCmsLivePreview(data, { adminOrigin: 'https://admin.example.com' })
   </script>

   <template>
     <CmsSections v-if="preview" :sections="preview.sections" :components="components" />
   </template>
   ```

   The composable does nothing unless the page runs in a frame, its URL has `?preview` and
   `adminOrigin` is an `http(s)` origin. Section markers and click handling start once the
   admin posts a draft of the page shown, so a site that frames the page itself, or a frame
   showing another page, changes nothing. It renders
   the draft the admin posts for the same page as `initial` (none while `initial` is empty), in
   the language chosen in the admin, and ignores messages from any other origin or window. When
   `initial` turns into another page, it drops the draft and asks the admin for a fresh one.
   The options may be reactive: when the URL loses `?preview` or `adminOrigin` stops being
   valid, it drops the draft, the section markers and the click handling. A URL change is seen
   at once on back and forward navigation and, where the browser has the Navigation API, on
   `pushState` and `replaceState`. Without the Navigation API, a `pushState` or `replaceState`
   that drops `?preview` takes effect at the next message or click, and one that adds it is not
   seen until the next load or back and forward navigation.
   During SSR and hydration it renders `initial` unchanged.

3. Optionally mark the parts of a section component with the field they show. A click on a
   marked element selects the section and focuses that field's input; a click elsewhere in the
   section focuses its first input.

   ```vue
   <template>
     <section>
       <h1 data-cms-field="title">{{ data.title }}</h1>
     </section>
   </template>
   ```

In the preview, `CmsSections` adds `data-cms-section` to each section component's root element,
so a section component needs a single root element to be clickable. Clicks inside sections do
not follow links. The posted data is the unsaved draft: fields the editor has not filled are
missing, and media and link fields are resolved as the Read API resolves them.
The posted draft is cleaned as Save cleans it (rich text sanitized, URL links and SEO text
trimmed, empty values dropped), whichever widget produced it. A URL link Save would refuse
(not `https://`, `http://`, `mailto:`, `tel:`, `/` or `#`) is left out of the preview.

### View live and View draft

The header of the page editor and of a routed collection item's editor links to the site in a
new tab. View draft opens `preview.url` with the saved draft's path; the site shows the draft
through the editor's session, as in the frame. View live opens `live.url` with the published
path, and only while the document is published in the chosen content language.

```ts
cmsAdmin({
  definitions,
  live: {
    url: ({ path, locale }) => `https://www.example.com${publicPath(contentLocales, locale, path)}`,
  },
  preview: {
    url: ({ id, path, locale, collection }) =>
      `https://www.example.com${path}?preview=${id}&locale=${locale}` +
      (collection ? `&collection=${collection}` : ''),
  },
})
```

Both functions get `{ id, path, locale, collection? }`. `collection` is the collection key of an
item and unset for a page. `path` is relative to the locale; `publicPath` from
`@opulonjs/cms/api` adds the locale prefix the Read API resolves, given the host's content
locales. A site that previews items separately from pages branches on `collection`. A URL that is not `http(s)` shows no link, and so does a missing
option. Items of collections that are not routed have neither link.

### Share a draft

Next to View draft, **Share draft** makes a link for a person without an admin account. The link is
`preview.url` with a `token` parameter added. It opens the saved draft of that one page or item,
later saves included, for 7 days or until someone revokes it. Whoever may edit the document may
create and revoke its link. A document has one link: a new one replaces it. Items of collections
that are not routed have no page, so they cannot be shared. The admin shows a link once, when it is
made, because the database holds only a hash of its token.

The preview route has to pass the token on. `previewPage` and `previewItem` take it after the
locale:

```ts
const query = new URL(url).searchParams
const token = query.get('token') ?? undefined
const page = await cms.previewPage(id, locale, token)
```

The API answers a token with the saved draft of its own document and nothing else. An unknown,
expired or revoked token answers 401, like a request without a session, and 429 after 30 wrong
ones in a minute from one address. Menus and settings on the shared page are the published ones,
as the Read API serves them.

With `cmsNitroPlugin` or `cmsNitroHooks`, a request with `?preview` and `?token` does not forward
the visitor's cookie, is never cached publicly, and is answered with `Referrer-Policy: no-referrer`
and `X-Robots-Tag: noindex, nofollow`. A site that uses `createCmsClient` alone does this itself on
its preview route:

- It answers the page's HTML, error pages included, with `Cache-Control: private, no-store`. A cache
  that keeps the HTML would go on showing the draft after the link has expired or been revoked.
- It keeps the address from other sites and search engines:

  ```html
  <meta name="referrer" content="no-referrer" /> <meta name="robots" content="noindex" />
  ```

The token is part of the page's address, so the site's own access logs hold it until it expires.

## Hide a section

Each section in the page editor has a **Hide on the site** switch, whatever its type. A hidden
section keeps its content in the draft, and the document stores `hidden: true` on it. The Read
API's `resolve()` leaves it out, so neither the public page nor its server-rendered HTML holds
it. The page preview keeps it with `hidden: true`, and `CmsSections` renders its root with
`data-cms-hidden` plus one `<style>` that outlines it, fades it and labels it "Hidden on the
site". Like click-to-select, the marker needs the section component to have a single root
element. Override `[data-cms-hidden]` in the site's CSS to style it differently.

Hiding and showing are draft changes like any other: they reach the site on publish and a
discarded draft undoes them. The switch is per section, not per locale. A section without the
key is visible, and showing a section again removes the key, so a page hidden and shown back
equals its published version.

## Publish a page for signed-in staff only

The page settings have a **Signed-in staff only** switch. A page published with it opens at its
normal address, but only for signed-in staff with the `cms.restricted.view` permission. The switch
is part of the draft: it takes effect on publish, and revisions keep it. The pages list marks these
pages, by the published version while there is one.

`cms.restricted.view` opens these pages on the site and nothing else: no drafts, no cms screens.
Super admins have it. Add it to your other staff roles yourself.

For everyone else the address behaves as if the page were unpublished: `resolve()` answers not found,
or the redirect rule that covers the address. Links, menus and system page paths to the page have the
`href` null, and the sitemap leaves it out. Links typed as plain URLs and files in the media library
are not protected.

`createCmsClient().resolve(path)` handles these pages. When the public answer is an uncached not found
or redirect, it asks `GET <apiPrefix>/cms/restricted?path=`, which answers the same page shape to
permitted staff. In the browser the session cookie goes along on the site's own origin. With
`cmsNitroPlugin` or `cmsNitroHooks`, server rendering forwards the visitor's cookie to that one
endpoint and answers the HTML with `Cache-Control: private, no-store`, so a Nuxt site on them needs
no change. A site that renders on a server without them does both itself:

- It forwards the visitor's cookie to `<apiPrefix>/cms/restricted`, on its own origin, and to no
  other read. Without the cookie staff get not found too.
- It answers the HTML with `Cache-Control: private, no-store` whenever the answer it was built from
  is not `public`, not found and redirects included. A cached page would be shown to everyone, and a
  cached not found would be shown to staff.

Host code that queries `cms.document` itself, such as a site search, must leave these pages out:

```sql
where published is not null and (published->>'restricted') is distinct from 'true'
```

`resolveLinks` from `@opulonjs/cms/server` leaves them out unless called with `{ restricted: true }`.

An address with such a page answers `private, no-store`, while a missing one is publicly cacheable, so
the headers show that something is there. **Unpublish these pages before you go back to a version of
the package without this setting:** it would serve them to everyone.

## Redirect a whole path prefix

A redirect whose source ends in `/*` matches every path below that prefix. Editors write it on
the Redirects screen, a host through `POST <apiPrefix>/cms/redirects` or a CSV import:

```csv
from,to,status
/testimonials/*,/reviews,301
/blog/*,/news/*,301
```

- `/testimonials/*` to `/reviews` sends every old testimonial address to one page.
- `/blog/*` to `/news/*` keeps the rest of the address: `/blog/a/b` goes to `/news/a/b`. A query
  on the target (`/news/*?ref=blog`) is kept too.

`/testimonials/*` matches neither `/testimonials` nor `/testimonials-old`. Published pages and
exact redirects win over a prefix, and a longer prefix wins over a shorter one. The `*` may only
be the whole last part of a path, and `/*` alone is not a source.

A redirect that would loop, or that points below its own prefix, is refused with the
`redirect_loop` conflict. The check sees the redirects and pages as they are at that moment:
deleting a redirect or unpublishing a page later can open a loop that no write refuses.

## Sitemap limits

The public `GET <apiPrefix>/cms/sitemap.xml` index links the files served by
`GET <apiPrefix>/cms/sitemaps/<name>.xml`. CMS pages, routed collections and module
contributions each supply a source. Empty sources retain one empty child.

Children contain at most 50,000 URLs and 10,000,000 uncompressed UTF-8 bytes.
The byte cap is below the [sitemaps protocol's
52,428,800-byte maximum](https://www.sitemaps.org/protocol.html) to leave memory
for source rows, serialization and response encoding within a Worker's 128 MB
isolate limit. Sizing counts the exact XML declaration, wrappers, lastmod,
escaped URLs, alternate links and x-default. A single entry too large to fit
fails the request instead of producing invalid XML.

Generation materializes each source's full list. Both the index and a child
request scan and serialize the full source to determine boundaries; the child
then renders its selected entries. The cap bounds child output, not source
memory or request CPU. Avoid relying on the Workers Free tier's 10 ms CPU
allowance for large sources. Use Workers Paid with a suitable budget and verify
production CPU and memory, or pre-generate large sitemap files outside the
request path. Paid defaults to 30 seconds of CPU and allows up to 300 seconds;
every isolate has 128 MB of memory. These [Workers limits](https://developers.cloudflare.com/workers/platform/limits/)
were checked on 2026-10-13. Concurrent requests and longer entries increase the
memory requirement.

## Child naming

A source that fits uses `<key>.xml`; a split source uses `<key>-1.xml`,
`<key>-2.xml`, and so on. Contributors must return entries in deterministic order.
Child URLs stay stable for the same source entries and request origin. Changes
to content or origin can change the split boundaries and filenames.
