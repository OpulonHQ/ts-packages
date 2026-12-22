import signedIn from './signed-in.mjs'

export default async (ctx) => {
  const { page, base, shot, check } = ctx
  await signedIn(ctx)
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write'], { origin: base })
  const run = Date.now().toString(36)
  const headers = { origin: base }
  const seo = { title: '', description: '', image: null, noindex: false }
  const at = (path) => ({ locales: { en: { path, available: true, seo } } })
  const post = async (path, data) => {
    const response = await page.request.post(`${base}/api/cms${path}`, { headers, data })
    check(response.status() === 200, `POST /api/cms${path} ${response.status()}`)
    return response.json()
  }
  const draft = (title) => ({
    ...at(`/share-${run}`),
    sections: [{ id: crypto.randomUUID(), type: 'hero', data: { title: { en: title } } }],
  })
  const { id, version } = await post('/pages', draft(`Shared ${run}`))
  const item = await post('/collections/posts/items', {
    ...at(`/blog/share-${run}`),
    data: { title: { en: `Shared post ${run}` } },
  })

  const stranger = await page.context().browser().newContext()
  const visit = async (link, name) => {
    const tab = await stranger.newPage()
    const preview = tab.waitForResponse((r) => r.url().includes('/preview?'))
    await tab.goto(link)
    const answer = await preview
    await tab.locator('#app > *').first().waitFor()
    const text = await tab.locator('#app').innerText()
    await tab.screenshot({ path: `${process.env.EVIDENCE_DIR}/${name}.png` })
    await tab.close()
    return { status: answer.status(), headers: answer.headers(), sent: answer.request().headers(), text }
  }
  const share = page.getByRole('dialog', { name: 'Share draft' })
  const copy = async (button) => {
    await share.getByRole('button', { name: button }).click()
    await share.getByText('The link is on the clipboard.').waitFor()
    return page.evaluate(() => navigator.clipboard.readText())
  }

  await page.goto(`${base}/admin/cms/pages/${id}`)
  await page.getByRole('button', { name: 'Share draft' }).click()
  await share.getByText('There is no share link yet.').waitFor()
  await shot('share-none')
  const first = await copy('Copy share link')
  await share.getByText(/The current link works until/).waitFor()
  await shot('share-copied')
  const opened = await visit(first, 'stranger-page')
  check(opened.status === 200 && opened.text.includes(`Shared ${run}`), `signed out, the link shows the draft: ${opened.status}`)
  check(!opened.sent.cookie && !opened.sent.referer, 'the preview request carried no cookie and no referrer')
  check(
    opened.headers['cache-control'] === 'private, no-store' && opened.headers['x-robots-tag'] === 'noindex, nofollow',
    `preview headers: ${opened.headers['cache-control']}; ${opened.headers['x-robots-tag']}`,
  )

  const saved = await page.request.put(`${base}/api/cms/pages/${id}/draft?version=${version}`, { headers, data: draft(`Later ${run}`) })
  check(saved.status() === 200, `a later save ${saved.status()}`)
  check((await visit(first, 'stranger-later')).text.includes(`Later ${run}`), 'the link shows the later save')

  const token = new URL(first).searchParams.get('token')
  const { request } = stranger
  for (const [method, path, status] of [
    ['get', `/items/${item.id}/preview?token=${token}`, 401],
    ['get', `/pages/${id}?token=${token}`, 401],
    ['get', `/settings/preview?token=${token}`, 401],
    ['post', `/pages/${id}/share-link?token=${token}`, 401],
    ['delete', `/pages/${id}?token=${token}`, 401],
  ]) {
    const answer = await request[method](`${base}/api/cms${path}`, { headers })
    check(answer.status() === status, `the token on ${method.toUpperCase()} ${path.split('?')[0]}: ${answer.status()}`)
  }

  const second = await copy('Copy a new link')
  check((await visit(first, 'stranger-replaced')).status === 401, 'the replaced link answers 401')
  check((await visit(second, 'stranger-second')).status === 200, 'the new link opens')
  await share.getByRole('button', { name: 'Revoke link' }).click()
  await share.getByText('The link no longer works.').waitFor()
  await shot('share-revoked')
  const revoked = await visit(second, 'stranger-revoked')
  const anonymous = await request.get(`${base}/api/cms/pages/${id}/preview`)
  check(revoked.status === 401 && anonymous.status() === 401, 'revoked answers as no token does: 401')

  await page.goto(`${base}/admin/cms/items/${item.id}`)
  await page.getByRole('button', { name: 'Share draft' }).click()
  const itemLink = await copy('Copy share link')
  const itemPage = await visit(itemLink, 'stranger-item')
  check(itemPage.status === 200 && itemPage.text.includes(`Shared post ${run}`), 'signed out, the item link shows the item draft')

  await page.setViewportSize({ width: 390, height: 844 })
  await shot('share-phone')
  check(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), 'no horizontal scroll at 390 px')

  const audit = await (await page.request.get(`${base}/api/audit?perPage=100`)).text()
  check(audit.includes('cms.page.shareLinkCreated') && audit.includes('cms.page.shareLinkRevoked'), 'the audit log has the created and revoked events')
  check(![first, second, itemLink].some((link) => audit.includes(new URL(link).searchParams.get('token'))), 'no token in the audit log')
}
