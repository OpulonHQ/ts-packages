import { createServer } from 'node:http'
import signedIn from './signed-in.mjs'

/** A server-rendered public site at the root of its own origin, in front of the Read API. The fixture's own
 *  site lives under /site and renders in the browser, so it neither owns a stored `/path#id` address, answers
 *  a redirect, nor has the heading in the page while Chrome scrolls to the fragment. */
export const publicSite = async (base) => {
  const server = createServer(async (request, response) => {
    const path = new URL(request.url, 'http://site').pathname
    const live = await (await fetch(`${base}/api/cms/resolve?path=${encodeURIComponent(path)}`)).json()
    if (live.kind === 'redirect') return response.writeHead(live.status, { location: live.to }).end()
    const html = live.kind === 'page' ? live.sections.map((section) => section.data.body ?? '').join('') : 'Not found'
    response.writeHead(live.kind === 'page' ? 200 : 404, { 'content-type': 'text/html; charset=utf-8' }).end(`<!doctype html>${html}`)
  })
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve))
  return { origin: `http://127.0.0.1:${server.address().port}`, close: () => server.close() }
}

export const landsOn = async (site, path, id) => {
  await site.waitForURL((url) => url.pathname === path && url.hash === `#${id}`)
  await site.waitForFunction((target) => {
    const top = document.getElementById(target)?.getBoundingClientRect().top
    return top !== undefined && scrollY > 0 && top > -1 && top < innerHeight
  }, id)
}

export default async (ctx) => {
  const { page, base, shot, check } = ctx
  await signedIn(ctx)
  const run = Date.now().toString(36)
  const [from, to, renamed] = [`/link-from-${run}`, `/link-to-${run}`, `/link-moved-${run}`]
  const api = async (method, url, data) => {
    const response = await page.request.fetch(`${base}/api/cms${url}`, { method, data, headers: { Origin: base } })
    check(response.status() === 200, `${method} /api/cms${url} ${response.status()} ${response.status() === 200 ? '' : await response.text()}`)
    return response.json()
  }
  const text = (path, title, body) => ({
    locales: { en: { path, available: true, seo: { title, description: '', image: null, noindex: false } } },
    sections: [{ id: crypto.randomUUID(), type: 'rich_text', data: { body: { en: body } } }],
  })
  const filler = '<p>filler</p>'.repeat(60)
  const title = `Price list ${run}`
  const target = await api('POST', '/pages', text(to, title, `<p>Prices</p>${filler}<h2 id="fees">Fees</h2><h2>Older</h2>${filler}`))
  await api('POST', `/pages/${target.id}/publish?version=${target.version}`)
  const created = await api('POST', '/pages', text(from, `Linking ${run}`, '<p>Jump</p>'))

  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`${base}/admin/cms/pages/${created.id}`)
  const body = page.locator('.ProseMirror[aria-label="Text"]').first()
  await body.waitFor()
  const toolbar = body.locator('xpath=ancestor::*[.//button[@aria-label="Link"]][1]')
  const dialog = page.getByRole('dialog')
  const search = dialog.getByRole('textbox', { name: 'Find a page or item' })
  const address = dialog.getByRole('textbox', { name: 'Link' })
  const openDialog = async () => {
    await body.locator('p').first().click()
    await page.keyboard.press('Home')
    await page.keyboard.press('Shift+End')
    await toolbar.getByRole('button', { name: 'Link' }).click()
    await search.waitFor()
  }

  await openDialog()
  await search.fill(`nothing-${run}`)
  await dialog.getByRole('status').filter({ hasText: 'Nothing found.' }).waitFor()
  await search.fill(`price list ${run}`)
  await search.press('Enter')
  const result = dialog.getByRole('button', { name: `${title} Page` })
  await result.waitFor()
  check((await body.locator('a').count()) === 0, 'Enter in the search keeps the dialog open and links nothing')
  await shot('search-results')
  await result.click()
  const heading = dialog.getByRole('group', { name: `Headings of ${title}` }).getByRole('button')
  await heading.first().waitFor()
  check((await heading.allInnerTexts()).join() === 'Fees', 'the chosen page lists its heading that has an address')
  check((await address.inputValue()) === to, `picking the page puts ${to} in the address field`)
  await dialog.getByRole('status').filter({ hasText: 'Some headings are missing here' }).waitFor()
  check((await result.getAttribute('aria-pressed')) === 'true', 'the chosen page is marked')
  await heading.first().click()
  check((await address.inputValue()) === `${to}#fees`, `picking the heading puts ${to}#fees in the address field`)
  await shot('heading-picked')
  await dialog.getByRole('button', { name: 'Apply' }).click()
  await body.locator(`a[href="${to}#fees"]`).waitFor()

  await page.setViewportSize({ width: 390, height: 700 })
  await openDialog()
  await search.fill(`price list ${run}`)
  await result.click()
  await heading.first().waitFor()
  const box = await dialog.evaluate((el) => {
    const { left, right, top, bottom } = el.getBoundingClientRect()
    return { left, right, top, bottom, width: innerWidth, height: innerHeight, overflow: document.documentElement.scrollWidth - innerWidth }
  })
  check(box.left >= 0 && box.right <= box.width && box.top >= 0 && box.bottom <= box.height && box.overflow <= 0, `at 390 px the dialog stays inside the viewport: ${JSON.stringify(box)}`)
  await shot('phone')
  await page.keyboard.press('Escape')
  await page.setViewportSize({ width: 1440, height: 900 })

  await page.getByRole('button', { name: 'Save draft' }).click()
  await page.getByRole('status').filter({ hasText: 'Draft saved.' }).waitFor()
  const done = page.waitForResponse((r) => r.url().includes(`/api/cms/pages/${created.id}/publish?`))
  await page.getByRole('button', { name: 'Publish', exact: true }).click()
  check((await done).status() === 200, 'Publish: POST .../publish 200')

  const fixture = await page.context().newPage()
  await fixture.goto(`${base}/site${from}`)
  const served = await fixture.getByRole('link', { name: 'Jump' }).getAttribute('href')
  check(served === `${to}#fees`, `the fixture's public page links to ${served}`)
  await fixture.close()

  const { origin, close } = await publicSite(base)
  const site = await page.context().newPage()
  try {
    await site.setViewportSize({ width: 1280, height: 720 })
    const follow = async (path, name) => {
      await site.goto(`${origin}${from}`)
      await site.getByRole('link', { name: 'Jump' }).click()
      await landsOn(site, path, 'fees')
      check(true, `following ${served} lands on the heading at ${site.url()}`)
      await site.screenshot({ path: `${process.env.EVIDENCE_DIR ?? '.'}/${name}.png` })
    }
    await follow(to, 'site-landed-on-heading')

    const current = await api('GET', `/pages/${target.id}`)
    const moved = { ...current.draft, locales: { en: { ...current.draft.locales.en, path: renamed } } }
    const saved = await api('PUT', `/pages/${target.id}/draft?version=${current.version}`, moved)
    await api('POST', `/pages/${target.id}/publish?version=${saved.version}`)
    await follow(renamed, 'site-landed-after-rename')
  } finally {
    await site.close()
    close()
  }
}
