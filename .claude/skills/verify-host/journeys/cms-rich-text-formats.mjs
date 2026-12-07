import signedIn from './signed-in.mjs'

export default async (ctx) => {
  const { page, base, shot, check } = ctx
  await signedIn(ctx)
  const run = Date.now().toString(36)
  const api = async (method, path, data) => {
    const response = await page.request.fetch(`${base}/api/cms${path}`, { method, data, headers: { Origin: base } })
    check(response.status() === 200, `${method} /api/cms${path} ${response.status()} ${response.status() === 200 ? '' : await response.text()}`)
    return response.json()
  }
  const marked = '<p>a <mark style="color:red" class="x" data-color="#f00">b</mark></p>'

  const post = await api('POST', '/collections/posts/items', {
    locales: {},
    data: {
      title: { en: `Formats ${run}` },
      body: { en: marked },
      faq: [{ id: crypto.randomUUID(), data: { question: { en: 'Q' }, answer: { en: marked } } }],
    },
  })
  check(post.draft.data.body.en === '<p>a <mark>b</mark></p>', `posts.body (format on) stores a bare mark: ${post.draft.data.body.en}`)
  check(post.draft.data.faq[0].data.answer.en === '<p>a b</p>', `faq answer (format off) drops the mark: ${post.draft.data.faq[0].data.answer.en}`)

  const created = await api('POST', '/pages', {
    locales: { en: { path: `/formats-${run}`, available: true, seo: { title: `Formats ${run}`, description: '', image: null, noindex: false } } },
    sections: [{ id: crypto.randomUUID(), type: 'rich_text', data: { body: { en: marked } } }],
  })
  check(created.draft.sections[0].data.body.en === '<p>a b</p>', `rich_text section (format off) drops the mark: ${created.draft.sections[0].data.body.en}`)

  const tools = (editable) =>
    editable.evaluate((el) => {
      let editor = el.parentElement
      while (editor && !editor.querySelector('button[aria-label="Bold"]')) editor = editor.parentElement
      return [...editor.querySelectorAll('button[aria-label]')].map((b) => b.getAttribute('aria-label'))
    })

  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`${base}/admin/cms/pages/${created.id}`)
  const sectionBody = page.locator('.ProseMirror[aria-label="Text"]').first()
  await sectionBody.waitFor()
  check(!(await tools(sectionBody)).includes('Highlight'), 'the page rich text section has no Highlight button')
  await shot('section-without-highlight')

  await page.goto(`${base}/admin/cms/items/${post.id}`)
  const body = page.locator('.ProseMirror[aria-label="Body"]').first()
  await body.waitFor()
  const answer = page.locator('.ProseMirror[aria-label="Answer"]').first()
  await answer.waitFor()
  const bodyTools = await tools(body)
  check(bodyTools[bodyTools.indexOf('Strikethrough') + 1] === 'Highlight', `Body offers Highlight after Strikethrough: ${bodyTools.join(', ')}`)
  check(!(await tools(answer)).includes('Highlight'), 'the list item Answer has no Highlight button')
  check((await body.locator('mark').count()) === 1, 'Body shows the stored mark')
  await shot('post-body-with-highlight')

  await body.click()
  await page.keyboard.press('Control+A')
  await page.keyboard.type('marked')
  await body.locator('p').filter({ hasText: /^marked$/ }).waitFor()
  check((await body.locator('mark').count()) === 0, 'typed text starts without a mark')
  await page.keyboard.press('Control+A')
  const toolbar = body.locator('xpath=ancestor::*[.//button[@aria-label="Highlight"]][1]')
  await toolbar.getByRole('button', { name: 'Highlight' }).click()
  await body.locator('mark').filter({ hasText: 'marked' }).waitFor()
  await shot('highlight-applied')

  await page.getByRole('button', { name: 'Save draft' }).click()
  await page.getByRole('status').filter({ hasText: 'Draft saved.' }).waitFor()
  const saved = await api('GET', `/items/${post.id}`)
  check(saved.draft.data.body.en === '<p><mark>marked</mark></p>', `the saved draft holds the mark the button made: ${saved.draft.data.body.en}`)
}
