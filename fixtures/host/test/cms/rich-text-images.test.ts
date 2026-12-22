import type { Item, PagePreview, PublicItems, ResolveResult } from '@opulonjs/cms/api'
import { expect, test } from 'vitest'
import { files } from '../media/helpers.ts'
import { locale, page, section, useCmsHost } from './helpers.ts'

const host = useCmsHost()

const resolve = (path: string) =>
  host.call<ResolveResult>('GET', `/resolve?path=${encodeURIComponent(path)}`, { as: null })
const tags = (headers: Headers) => (headers.get('cache-tag') ?? '').split(',')
const reference = (id: string) => `<img data-media="${id}">`
const text = (html: string) => section('rich_text', { body: { en: html } })

const createPost = async (data: Record<string, unknown>, locales = {}) => {
  const { status, body } = await host.call<Item>('POST', '/collections/posts/items', {
    body: { locales, data: { title: { en: 'Post' }, ...data } },
  })
  expect(status).toBe(200)
  return body
}
const storedBody = async (html: string) =>
  (await createPost({ body: { en: html } })).draft.data.body

const rendered = (html: string) =>
  [...html.matchAll(/<img ([^>]*)>/g)].map(([, attributes = '']) =>
    Object.fromEntries(
      [...attributes.matchAll(/([a-z-]+)="([^"]*)"/g)].map(([, name, value]) => [name, value]),
    ),
  )

const id = '0b8f6c1e-5a3d-4c2b-9e7f-1a2b3c4d5e6f'
test.each([
  [
    'keeps an image by its media id',
    `<p>a</p><img data-media="${id}">`,
    `<p>a</p>${reference(id)}`,
  ],
  [
    'drops every other attribute of an image',
    `<img data-media="${id}" src="https://evil.example/x.png" srcset="https://evil.example/x.png 2x"` +
      ' style="position:fixed" class="x" id="y" alt="z" width="1" onerror="alert(1)" onload="alert(2)">',
    reference(id),
  ],
  [
    'drops an image without a media id',
    '<p>a<img src="https://evil.example/x.png" onerror="alert(1)">b</p>',
    '<p>ab</p>',
  ],
  ['drops an image with a malformed id', '<p>a</p><img data-media="../../etc">', '<p>a</p>'],
  ['drops an image with an empty id', '<p>a</p><img data-media="">', '<p>a</p>'],
  [
    'drops an image whose id holds quotes',
    `<p>a</p><img data-media="${id}&quot; onerror=&quot;alert(1)">` +
      `<img data-media='${id}" onerror="alert(1)'>`,
    '<p>a</p>',
  ],
  [
    'drops an image whose id has a line after it',
    `<p>a</p><img data-media="${id}\nonerror=alert(1)">`,
    '<p>a</p>',
  ],
])('a field with images %s', async (_, html, clean) => {
  expect(await storedBody(html)).toEqual({ en: clean })
})

test('a field without images drops an image by media id', async () => {
  const faq = [{ id: crypto.randomUUID(), data: { answer: { en: `<p>a</p>${reference(id)}` } } }]
  expect((await createPost({ faq })).draft.data.faq).toEqual([
    { id: faq[0]!.id, data: { answer: { en: '<p>a</p>' } } },
  ])
})

test('a published text shows its images with responsive URLs, dimensions and alt text per locale', async () => {
  const lake = await host.upload(files.png(800, 600), 'lake.png', {
    en: 'A "wide" <lake> & more',
    it: 'Un lago',
  })
  const created = await host.create(
    page({ en: '/inline', it: '/in-linea' }, [text(`<p>a</p>${reference(lake)}<p>b</p>`)]),
  )
  expect((await host.publish(created.body.id)).status).toBe(200)

  const answer = async (path: string) => {
    const { body, headers } = await resolve(path)
    if (body.kind !== 'page') throw new Error(`${path} answered ${body.kind}`)
    return { html: String(body.sections[0]?.data.body), headers }
  }
  const en = await answer('/inline')
  const image = {
    src: `/media/${lake}/1/lake.png`,
    srcset: expect.stringMatching(/ 320w, .* 800w$/),
    width: '800',
    height: '600',
  }
  expect(rendered(en.html)).toEqual([
    { ...image, alt: 'A &quot;wide&quot; &lt;lake&gt; &amp; more' },
  ])
  expect(en.html).toMatch(/^<p>a<\/p><img [^>]*><p>b<\/p>$/)
  expect(tags(en.headers)).toContain(`media:${lake}`)
  expect(rendered((await answer('/it/in-linea')).html)).toEqual([{ ...image, alt: 'Un lago' }])
})

test('replacing an inline image purges the answers that show it, which then show the new file', async () => {
  const lake = await host.upload(files.png(800, 600), 'lake.png')
  const post = await createPost({ body: { en: reference(lake) } }, { en: locale('/lake-post') })
  await host.publishDraft(`/items/${post.id}`)
  const list = () =>
    host.call<PublicItems>('GET', `/collections/posts?ids=${post.id}`, { as: null })
  const before = await list()
  expect(rendered(String(before.body.rows[0]?.data.body))).toMatchObject([
    { src: `/media/${lake}/1/lake.png` },
  ])

  const start = host.purged.length
  const file = new FormData()
  file.append('file', new File([files.png(1200, 900).slice()], 'new.png', { type: 'image/png' }))
  const replaced = await host.fetch(`https://host.test/api/media/items/${lake}/file`, {
    method: 'PUT',
    body: await new Response(file).blob(),
  })
  expect(replaced.status).toBe(200)
  const purged = host.purged.slice(start).flat()
  expect(tags(before.headers).some((tag) => purged.includes(tag))).toBe(true)
  expect(rendered(String((await list()).body.rows[0]?.data.body))).toMatchObject([
    { src: `/media/${lake}/2/new.png`, width: '1200' },
  ])
})

test('an image whose media is gone or is a PDF leaves no tag, and the answer keeps its cache tag', async () => {
  const gone = crypto.randomUUID()
  const upload = new FormData()
  upload.append('file', new File([files.pdf().slice()], 'a.pdf', { type: 'application/pdf' }))
  const pdf = (await (
    await host.fetch('https://host.test/api/media/items', {
      method: 'POST',
      body: await new Response(upload).blob(),
    })
  ).json()) as { id: string }
  const created = await host.create(
    page({ en: '/gone' }, [text(`<p>a</p>${reference(gone)}${reference(pdf.id)}<p>b</p>`)]),
  )
  await host.publish(created.body.id)
  const { body, headers } = await resolve('/gone')
  expect(body).toMatchObject({ sections: [{ data: { body: '<p>a</p><p>b</p>' } }] })
  expect(tags(headers)).toEqual(expect.arrayContaining([`media:${gone}`, `media:${pdf.id}`]))
})

test('the page preview, the unsaved preview and the item preview show the image of the published text', async () => {
  const lake = await host.upload(files.png(800, 600), 'lake.png', { en: 'A lake' })
  const draft = page({ en: '/preview-inline' }, [text(reference(lake))])
  const created = (await host.create(draft)).body
  await host.publish(created.id)
  const { body } = await resolve('/preview-inline')
  const published = body.kind === 'page' ? body.sections[0]?.data.body : undefined
  expect(rendered(String(published))).toMatchObject([{ alt: 'A lake' }])

  const path = `/pages/${created.id}/preview`
  const saved = await host.call<PagePreview>('GET', path)
  expect(saved.body.sections[0]?.data.body).toBe(published)
  const unsaved = await host.call<PagePreview>('POST', path, { body: draft })
  expect(unsaved.body.sections[0]?.data.body).toBe(published)

  const post = await createPost({ body: { en: reference(lake) }, cover: lake })
  const item = await host.call<{ data: Record<string, unknown> }>(
    'GET',
    `/items/${post.id}/preview`,
  )
  expect(item.body.data).toMatchObject({ body: published, cover: lake })
})
