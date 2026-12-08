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
  const spans =
    '<p><span data-color="primary">a</span> <span data-color="evil">b</span> ' +
    '<span style="color:red" class="x" data-color="secondary">c</span> <span>d</span></p>'
  const marks =
    '<p><mark data-color="primary">a</mark> <mark data-color="evil">b</mark> ' +
    '<mark style="background:red" class="x" data-color="secondary">c</mark> <mark style="x">d</mark> ' +
    '<span data-color="primary">e</span></p>'

  const post = await api('POST', '/collections/posts/items', {
    locales: {},
    data: {
      title: { en: `Formats ${run}` },
      body: { en: marked, it: spans },
      faq: [{ id: crypto.randomUUID(), data: { question: { en: 'Q' }, answer: { en: marked, it: spans } } }],
    },
  })
  check(post.draft.data.body.en === '<p>a <mark>b</mark></p>', `posts.body (bare highlight) stores a bare mark: ${post.draft.data.body.en}`)
  check(
    post.draft.data.body.it === '<p><span data-color="primary">a</span> b <span data-color="secondary">c</span> d</p>',
    `posts.body (text colours) keeps allowed names only, without style or class: ${post.draft.data.body.it}`,
  )
  check(post.draft.data.faq[0].data.answer.en === '<p>a b</p>', `faq answer (no format) drops the mark: ${post.draft.data.faq[0].data.answer.en}`)
  check(post.draft.data.faq[0].data.answer.it === '<p>a b c d</p>', `faq answer (no format) drops every span: ${post.draft.data.faq[0].data.answer.it}`)

  const created = await api('POST', '/pages', {
    locales: { en: { path: `/formats-${run}`, available: true, seo: { title: `Formats ${run}`, description: '', image: null, noindex: false } } },
    sections: [{ id: crypto.randomUUID(), type: 'rich_text', data: { body: { en: marks } } }],
  })
  check(
    created.draft.sections[0].data.body.en ===
      '<p><mark data-color="primary">a</mark> b <mark data-color="secondary">c</mark> <mark>d</mark> e</p>',
    `rich_text section (highlight colours) keeps allowed names and the bare mark, drops the rest: ${created.draft.sections[0].data.body.en}`,
  )

  const tools = (editable) =>
    editable.evaluate((el) => {
      let editor = el.parentElement
      while (editor && !editor.querySelector('button[aria-label="Bold"]')) editor = editor.parentElement
      return [...editor.querySelectorAll('button[aria-label]')].map((b) => b.getAttribute('aria-label'))
    })

  const toolbarOf = (editable, name) => editable.locator(`xpath=ancestor::*[.//button[@aria-label="${name}"]][1]`)

  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`${base}/admin/cms/pages/${created.id}`)
  const sectionBody = page.locator('.ProseMirror[aria-label="Text"]').first()
  await sectionBody.waitFor()
  const sectionTools = await tools(sectionBody)
  check(sectionTools[sectionTools.indexOf('Strikethrough') + 1] === 'Highlight', `the page rich text section offers Highlight after Strikethrough: ${sectionTools.join(', ')}`)
  check(!sectionTools.includes('Text colour'), 'the page rich text section has no Text colour button')
  check((await sectionBody.locator('mark').count()) === 3, 'the section shows the three stored marks')
  const painted = await sectionBody.locator('mark[data-color="primary"]').evaluate((el) => getComputedStyle(el).backgroundColor)
  check(painted === 'rgb(15, 118, 110)', `a primary highlight is painted with its preview in the editing area: ${painted}`)
  await toolbarOf(sectionBody, 'Highlight').getByRole('button', { name: 'Highlight' }).click()
  await page.getByRole('button', { name: 'Primary', exact: true }).waitFor()
  check((await page.getByRole('button', { name: 'Secondary', exact: true }).count()) === 1, 'the Highlight popover lists Primary and Secondary')
  await shot('section-highlight-colours')
  await page.keyboard.press('Escape')

  await page.goto(`${base}/admin/cms/items/${post.id}`)
  const body = page.locator('.ProseMirror[aria-label="Body"]').first()
  await body.waitFor()
  const answer = page.locator('.ProseMirror[aria-label="Answer"]').first()
  await answer.waitFor()
  const bodyTools = await tools(body)
  const afterStrike = bodyTools.slice(bodyTools.indexOf('Strikethrough') + 1).slice(0, 2)
  check(afterStrike.join() === 'Highlight,Text colour', `Body offers Highlight and Text colour after Strikethrough: ${bodyTools.join(', ')}`)
  const answerTools = await tools(answer)
  check(!answerTools.includes('Highlight') && !answerTools.includes('Text colour'), 'the list item Answer has no Highlight or Text colour button')
  check((await body.locator('mark').count()) === 1, 'Body shows the stored mark')
  await shot('post-body-with-formats')

  await body.click()
  await page.keyboard.press('Control+A')
  await page.keyboard.type('marked')
  await body.locator('p').filter({ hasText: /^marked$/ }).waitFor()
  check((await body.locator('mark, span[data-color]').count()) === 0, 'typed text starts without a mark or a colour')
  await page.keyboard.press('Control+A')
  const toolbar = toolbarOf(body, 'Text colour')
  await toolbar.getByRole('button', { name: 'Highlight' }).click()
  await body.locator('mark').filter({ hasText: 'marked' }).waitFor()
  await toolbar.getByRole('button', { name: 'Text colour' }).click()
  const secondary = page.getByRole('button', { name: 'Secondary', exact: true })
  await secondary.waitFor()
  check((await page.getByRole('button', { name: 'Primary', exact: true }).count()) === 1, 'the Text colour popover lists Primary and Secondary')
  check((await page.getByRole('button', { name: 'Remove colour' }).count()) === 1, 'the Text colour popover has Remove colour')
  await shot('text-colour-popover')
  await secondary.click()
  const coloured = body.locator('span[data-color="secondary"]').filter({ hasText: 'marked' })
  await coloured.waitFor()
  const colour = await coloured.evaluate((el) => getComputedStyle(el).color)
  check(colour === 'rgb(180, 83, 9)', `the chosen colour is painted with its preview in the editing area: ${colour}`)
  await toolbar.getByRole('button', { name: 'Text colour' }).click()
  await secondary.waitFor()
  check((await secondary.getAttribute('aria-pressed')) === 'true', 'the chosen colour shows as pressed')
  await page.keyboard.press('Escape')
  await shot('highlight-and-colour-applied')

  await page.getByRole('button', { name: 'Save draft' }).click()
  await page.getByRole('status').filter({ hasText: 'Draft saved.' }).waitFor()
  const saved = await api('GET', `/items/${post.id}`)
  check(
    saved.draft.data.body.en === '<p><span data-color="secondary"><mark>marked</mark></span></p>',
    `the saved draft holds the mark and the colour name, no style: ${saved.draft.data.body.en}`,
  )
}
