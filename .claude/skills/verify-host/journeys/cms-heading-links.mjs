import signedIn from './signed-in.mjs'

export default async (ctx) => {
  const { page, base, shot, check } = ctx
  await signedIn(ctx)
  const run = Date.now().toString(36)
  const path = `/anchors-${run}`
  const api = async (method, url, data) => {
    const response = await page.request.fetch(`${base}/api/cms${url}`, { method, data, headers: { Origin: base } })
    check(response.status() === 200, `${method} /api/cms${url} ${response.status()} ${response.status() === 200 ? '' : await response.text()}`)
    return response.json()
  }
  const filler = '<p>filler</p>'.repeat(60)
  const old = `<p>Jump</p>${filler}<h2>What it costs</h2><p>after</p>`
  const created = await api('POST', '/pages', {
    locales: { en: { path, available: true, seo: { title: `Anchors ${run}`, description: '', image: null, noindex: false } } },
    sections: [
      { id: crypto.randomUUID(), type: 'rich_text', data: { body: { en: `${old}<h3 id="x y">bad</h3><h3 id="dup">one</h3><h3 id="dup">two</h3>` } } },
    ],
  })
  const storedOld = created.draft.sections[0].data.body.en
  check(storedOld === `${old}<h3>bad</h3><h3 id="dup">one</h3><h3>two</h3>`, `Save keeps a heading without an id as it was, drops an invalid id and a repeated one: ...${storedOld.slice(-90)}`)

  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`${base}/admin/cms/pages/${created.id}`)
  const body = page.locator('.ProseMirror[aria-label="Text"]').first()
  await body.waitFor()
  const toolbar = body.locator('xpath=ancestor::*[.//button[@aria-label="Link"]][1]')
  check((await body.locator('> *').last().evaluate((el) => el.tagName)) === 'H3', 'a text that ends in a heading opens without an added empty paragraph')
  await body.locator('p').first().click()
  await page.keyboard.press('Home')
  await page.keyboard.press('Shift+End')
  await page.waitForTimeout(1000)
  check((await page.getByText('Unsaved changes').count()) === 0, 'opening a page saved before heading ids and selecting text leaves it without unsaved changes')
  await toolbar.getByRole('button', { name: 'Link' }).click()
  const target = page.getByRole('group', { name: 'Headings in this text' }).getByRole('button', { name: 'What it costs', exact: true })
  await target.waitFor()
  await shot('link-dialog-headings')
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base })
  await page.getByRole('button', { name: 'Copy the address of What it costs' }).click()
  await page.getByRole('status').filter({ hasText: 'Address copied: What it costs' }).waitFor()
  const copied = await page.evaluate(() => navigator.clipboard.readText())
  const copiedId = await body.locator('h2').getAttribute('id')
  check(/^h-[0-9a-f]{8}$/.test(copiedId ?? '') && copied === `${path}#${copiedId}`, `the copy button gave the heading an id and copied ${copied}`)
  check((await page.getByText('Unsaved changes').count()) > 0, 'the id given by the copy is an unsaved change')
  await shot('link-dialog-address-copied')
  await target.click()
  const link = body.locator('a').filter({ hasText: 'Jump' })
  await link.waitFor()
  const href = await link.getAttribute('href')
  const id = await body.locator('h2').getAttribute('id')
  check(id === copiedId && href === `#${id}`, `picking the heading linked the selection to ${href}, the id the copy gave it`)

  const publish = async () => {
    await page.getByRole('button', { name: 'Save draft' }).click()
    await page.getByRole('status').filter({ hasText: 'Draft saved.' }).waitFor()
    const done = page.waitForResponse((r) => r.url().includes(`/api/cms/pages/${created.id}/publish?`))
    await page.getByRole('button', { name: 'Publish', exact: true }).click()
    check((await done).status() === 200, 'Publish: POST .../publish 200')
    await page.getByRole('status').filter({ hasText: 'Published.' }).waitFor()
  }
  const clickHeading = async (heading, text) => {
    await heading.click()
    await page.waitForFunction(([el, wanted]) => el.editor.state.selection.$from.parent.textContent === wanted, [await body.elementHandle(), text])
  }
  await clickHeading(body.locator('h3').last(), 'two')
  await page.keyboard.press('End')
  await page.keyboard.press('Enter')
  await page.keyboard.type('tail')
  await body.locator('p').filter({ hasText: /^tail$/ }).waitFor()
  check((await body.locator('> *').last().evaluate((el) => el.tagName)) === 'P', 'Enter at the end of the last heading starts a paragraph below it')
  await publish()

  await clickHeading(body.locator('h2'), 'What it costs')
  await page.keyboard.press('End')
  await page.keyboard.type(', reworded')
  await body.locator('h2').filter({ hasText: 'What it costs, reworded' }).waitFor()
  check((await body.locator('h2').getAttribute('id')) === id, `the reworded heading keeps id ${id}`)
  await shot('heading-reworded')
  await publish()

  const resolved = await (await page.request.get(`${base}/api/cms/resolve?path=${encodeURIComponent(path)}`)).json()
  const html = resolved.sections[0].data.body
  check(html.includes(`<a href="#${id}"`) || html.includes(`href="#${id}"`), `the Read API serves the link href="#${id}"`)
  check(html.includes(`<h2 id="${id}">What it costs, reworded</h2>`), `the Read API serves <h2 id="${id}">What it costs, reworded</h2>`)

  const site = await page.context().newPage()
  await site.setViewportSize({ width: 1280, height: 720 })
  await site.goto(`${base}/site${path}`)
  const heading = site.locator(`h2#${id}`)
  await heading.waitFor()
  check(!(await heading.evaluate((el) => el.getBoundingClientRect().top < innerHeight)), 'on the site the heading starts below the fold')
  await site.getByRole('link', { name: 'Jump' }).click()
  await site.waitForFunction((hash) => location.hash === hash, `#${id}`)
  await site.waitForFunction((target) => {
    const top = document.getElementById(target).getBoundingClientRect().top
    return top >= 0 && top < innerHeight
  }, id)
  check(true, `clicking the link on ${site.url()} scrolled to the reworded heading`)
  await site.screenshot({ path: `${process.env.EVIDENCE_DIR ?? '.'}/site-scrolled-to-heading.png` })
  await site.close()
}
