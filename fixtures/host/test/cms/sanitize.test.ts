import type { Item } from '@opulonjs/cms/api'
import { sanitizeRichText } from '@opulonjs/cms/server'
import { expect, test } from 'vitest'
import { page, section, useCmsHost } from './helpers.ts'

const host = useCmsHost()

const stored = async (html: string) => {
  const { body } = await host.create(
    page({ en: `/s-${crypto.randomUUID()}` }, [section('rich_text', { body: { en: html } })]),
  )
  return (body.draft.sections[0]?.data as { body?: { en?: string } }).body?.en
}

test('rich text keeps the restricted format', async () => {
  const html =
    '<h2>Title</h2><p><strong>b</strong> <em>i</em> <u>u</u> <s>s</s> <a href="https://example.test/x">link</a></p>' +
    '<ul><li><p>one</p></li></ul><ol><li><p>two</p></li></ol><blockquote><p>q</p></blockquote>'
  expect(await stored(html)).toBe(html)
})

test.each([
  ['scripts with their content', '<p>a</p><script>alert(1)</script>', '<p>a</p>'],
  ['event handlers', '<p onclick="alert(1)">a</p>', '<p>a</p>'],
  ['javascript: links', '<p><a href="javascript:alert(1)">x</a></p>', '<p><a>x</a></p>'],
  [
    'images and iframes',
    '<p>a<img src="x" onerror="alert(1)"><iframe src="//evil"></iframe></p>',
    '<p>a</p>',
  ],
  ['styles and classes', '<p style="color:red" class="x">a</p>', '<p>a</p>'],
  ['tags outside the format, keeping their text', '<h1>Big</h1><div><span>t</span></div>', 'Bigt'],
  ['svg payloads', '<svg><script>alert(1)</script></svg><p>ok</p>', '<p>ok</p>'],
])('rich text drops %s', async (_, html, clean) => {
  expect(await stored(html)).toBe(clean)
})

const longId = 'a'.repeat(65)
test.each([
  [
    'keeps a safe id on h2 and h3, and a link to it',
    '<h2 id="intro">A</h2><h3 id="a_B-2">B</h3><p><a href="#intro">up</a></p>',
    '<h2 id="intro">A</h2><h3 id="a_B-2">B</h3><p><a href="#intro">up</a></p>',
  ],
  [
    'drops an id with characters outside letters, digits, - and _',
    '<h2 id="a b">A</h2><h2 id="x&quot;onclick=&quot;y">B</h2><h3 id="č">C</h3><h3 id="">D</h3>',
    '<h2>A</h2><h2>B</h2><h3>C</h3><h3>D</h3>',
  ],
  [
    'drops an id over 64 characters',
    `<h2 id="${longId}">A</h2><h2 id="${longId.slice(1)}">B</h2>`,
    `<h2>A</h2><h2 id="${longId.slice(1)}">B</h2>`,
  ],
  [
    'drops a repeated id, keeping the first',
    '<h2 id="a">A</h2><h3 id="a">B</h3><h2 id="a">C</h2>',
    '<h2 id="a">A</h2><h3>B</h3><h2>C</h2>',
  ],
  [
    'drops an id on anything but h2 and h3',
    '<p id="a">x <a id="b" href="#a">y</a></p><ul id="c"><li id="d"><p>z</p></li></ul>',
    '<p>x <a href="#a">y</a></p><ul><li><p>z</p></li></ul>',
  ],
])('rich text %s', async (_, html, clean) => {
  expect(await stored(html)).toBe(clean)
})

test.each([
  [
    'keeps a new-tab link and sets its rel',
    '<p><a href="https://example.test/x" target="_blank">x</a></p>',
    '<p><a target="_blank" rel="noopener noreferrer" href="https://example.test/x">x</a></p>',
  ],
  [
    'replaces the rel an editor sent with a new-tab link',
    '<p><a target="_blank" rel="opener nofollow" href="https://example.test/x">x</a></p>',
    '<p><a target="_blank" rel="noopener noreferrer" href="https://example.test/x">x</a></p>',
  ],
  [
    'drops any other target',
    '<p><a href="https://example.test/x" target="_top">x</a></p>',
    '<p><a href="https://example.test/x">x</a></p>',
  ],
  [
    'drops a rel without a target',
    '<p><a href="https://example.test/x" rel="opener">x</a></p>',
    '<p><a href="https://example.test/x">x</a></p>',
  ],
  [
    'still drops a javascript: href on a new-tab link',
    '<p><a href="javascript:alert(1)" target="_blank">x</a></p>',
    '<p><a target="_blank" rel="noopener noreferrer">x</a></p>',
  ],
])('rich text %s', async (_, html, clean) => {
  expect(await stored(html)).toBe(clean)
})

test('rich text that sanitizes to nothing is not stored', async () => {
  expect(await stored('<script>x</script>')).toBeUndefined()
})

const storedPost = async (data: Record<string, unknown>) =>
  (await host.call<Item>('POST', '/collections/posts/items', { body: { locales: {}, data } })).body
    .draft.data

test('a field with the highlight format keeps a bare mark', async () => {
  expect(await storedPost({ body: { en: '<p>a <mark>b</mark></p>' } })).toEqual({
    body: { en: '<p>a <mark>b</mark></p>' },
  })
  expect(
    await storedPost({
      body: {
        en: '<p><mark style="background-color: red" class="x" data-color="red">b</mark></p>',
      },
    }),
  ).toEqual({ body: { en: '<p><mark>b</mark></p>' } })
})

const answer = (id: string, html: string) => ({ faq: [{ id, data: { answer: { en: html } } }] })
const storedBody = async (html: string) => (await storedPost({ body: { en: html } })).body

test('a field without the highlight format drops the mark and keeps its text', async () => {
  const id = crypto.randomUUID()
  expect(await storedPost(answer(id, '<p>a <mark>b</mark></p>'))).toEqual(answer(id, '<p>a b</p>'))
})

test.each([
  [
    'keeps a span with an allowed colour name',
    '<p>a <span data-color="primary">b</span></p>',
    '<p>a <span data-color="primary">b</span></p>',
  ],
  [
    'drops a span with an unknown colour name and keeps its text',
    '<p>a <span data-color="evil">b</span></p>',
    '<p>a b</p>',
  ],
  [
    'drops style, class and other attributes from an allowed span',
    '<p><span style="color:red" class="x" id="y" data-color="secondary">b</span></p>',
    '<p><span data-color="secondary">b</span></p>',
  ],
  [
    'drops a span without a colour name and keeps its text',
    '<p>a <span>b</span> <span style="color:red">c</span></p>',
    '<p>a b c</p>',
  ],
  [
    'keeps an allowed span that follows a dropped one',
    '<p><span data-color="evil">a</span> <span data-color="primary">b</span></p>',
    '<p>a <span data-color="primary">b</span></p>',
  ],
  [
    'keeps an allowed span inside a dropped one',
    '<p><span data-color="evil">a<span data-color="primary">b</span></span></p>',
    '<p>a<span data-color="primary">b</span></p>',
  ],
])('a field with text colours %s', async (_, html, clean) => {
  expect(await storedBody(html)).toEqual({ en: clean })
})

test.each([
  [
    'keeps a mark with an allowed colour name',
    '<p>a <mark data-color="primary">b</mark></p>',
    '<p>a <mark data-color="primary">b</mark></p>',
  ],
  [
    'drops a mark with an unknown colour name and keeps its text',
    '<p>a <mark data-color="evil">b</mark></p>',
    '<p>a b</p>',
  ],
  [
    'drops style and class from an allowed mark',
    '<p><mark style="background:red" class="x" data-color="secondary">b</mark></p>',
    '<p><mark data-color="secondary">b</mark></p>',
  ],
  [
    'keeps a bare mark bare',
    '<p>a <mark style="x" class="y">b</mark></p>',
    '<p>a <mark>b</mark></p>',
  ],
  [
    'keeps an allowed mark that follows a dropped one',
    '<p><mark data-color="evil">a</mark> <mark data-color="primary">b</mark></p>',
    '<p>a <mark data-color="primary">b</mark></p>',
  ],
  [
    'drops a coloured span, which the field does not turn on',
    '<p>a <span data-color="primary">b</span></p>',
    '<p>a b</p>',
  ],
])('a field with highlight colours %s', async (_, html, clean) => {
  expect(await stored(html)).toBe(clean)
})

test('a field without a colour format drops coloured spans and marks', async () => {
  const id = crypto.randomUUID()
  expect(
    await storedPost(
      answer(id, '<p><span data-color="primary">a</span> <mark data-color="primary">b</mark></p>'),
    ),
  ).toEqual(answer(id, '<p>a b</p>'))
})

test('the public sanitizer takes only the html, so it maps over a list', () => {
  expect(['<p>a <mark>b</mark></p>', '<p>c</p>'].map(sanitizeRichText)).toEqual([
    '<p>a b</p>',
    '<p>c</p>',
  ])
})
