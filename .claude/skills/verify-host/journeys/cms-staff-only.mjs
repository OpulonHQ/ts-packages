import signedIn from './signed-in.mjs'

export default async (ctx) => {
  const { page, base, shot, check } = ctx
  await signedIn(ctx)
  const run = Date.now().toString(36)
  const path = `/staff-${run}`
  const created = await page.request.post(`${base}/api/cms/pages`, {
    headers: { origin: base },
    data: {
      locales: { en: { path, available: true, seo: { title: `Rota ${run}`, description: '', image: null, noindex: false } } },
      sections: [{ id: crypto.randomUUID(), type: 'hero', data: { title: { en: `Rota ${run}` } } }],
    },
  })
  check(created.status() === 200, `POST /api/cms/pages ${created.status()}`)
  const { id } = await created.json()

  const visitor = await page.context().browser().newContext()
  const staff = page.context()
  const visit = async (context, name, opens) => {
    const tab = await context.newPage()
    await tab.goto(`${base}/site${path}`)
    const shown = opens ? tab.getByRole('heading', { name: `Rota ${run}` }) : tab.getByRole('alert')
    await shown.waitFor()
    await tab.screenshot({ path: `${process.env.EVIDENCE_DIR}/${name}.png` })
    await tab.close()
    check(true, `${name}: ${opens ? 'the page shows' : 'nothing is published here'}`)
  }
  const resolved = async () => {
    const answer = await visitor.request.get(`${base}/api/cms/resolve?path=${path}`)
    return { kind: (await answer.json()).kind, policy: answer.headers()['cache-control'] }
  }
  const inSitemap = async () =>
    (await (await visitor.request.get(`${base}/api/cms/sitemaps/cms.pages.xml`)).text()).includes(path)
  const publish = async () => {
    const answer = page.waitForResponse((r) => r.url().includes(`/api/cms/pages/${id}/publish?`))
    await page.getByRole('button', { name: 'Publish', exact: true }).click()
    check((await answer).status() === 200, 'Publish: POST .../publish 200')
    await page.getByRole('status').filter({ hasText: 'Published.' }).waitFor()
  }

  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`${base}/admin/cms/pages/${id}`)
  await publish()
  await visit(visitor, 'visitor-before', true)
  const before = await resolved()
  check(before.kind === 'page' && before.policy.startsWith('public'), `before: ${before.kind}, ${before.policy}`)
  check(await inSitemap(), 'before: in the sitemap')

  await page.getByRole('navigation', { name: 'Page outline' }).getByRole('button', { name: /Page settings/ }).click()
  const toggle = page.getByRole('switch', { name: 'Signed-in staff only' })
  await toggle.click()
  await toggle.and(page.locator('[aria-checked="true"]')).waitFor()
  await page.getByRole('region', { name: 'Unsaved changes' }).waitFor()
  await shot('setting-on')
  await page.getByRole('button', { name: 'Save draft' }).click()
  await page.getByRole('status').filter({ hasText: 'Draft saved.' }).waitFor()
  await visit(visitor, 'visitor-draft-only', true)

  await publish()
  await visit(visitor, 'visitor-restricted', false)
  await visit(staff, 'staff-restricted', true)
  await visit(visitor, 'visitor-after-staff', false)
  const after = await resolved()
  check(after.kind === 'not_found' && after.policy === 'private, no-store', `restricted: ${after.kind}, ${after.policy}`)
  check(!(await inSitemap()), 'restricted: not in the sitemap')

  await page.goto(`${base}/admin/cms/pages`)
  await page.getByRole('searchbox').or(page.getByRole('textbox', { name: /Search/ })).first().fill(run)
  await page.getByRole('row').filter({ hasText: path }).filter({ hasText: 'Signed-in staff only' }).waitFor()
  await shot('list-marked')

  await page.goto(`${base}/admin/cms/pages/${id}`)
  await page.getByRole('navigation', { name: 'Page outline' }).getByRole('button', { name: /Page settings/ }).click()
  check((await toggle.getAttribute('aria-checked')) === 'true', 'the setting is on after a reload')
  await page.setViewportSize({ width: 390, height: 844 })
  await toggle.scrollIntoViewIfNeeded()
  await shot('setting-phone')
  check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no horizontal scroll at 390 px')
  await toggle.click()
  await publish()
  await visit(visitor, 'visitor-open-again', true)
  const again = await resolved()
  check(again.kind === 'page' && again.policy.startsWith('public'), `open again: ${again.kind}, ${again.policy}`)
}
