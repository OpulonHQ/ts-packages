import signedIn from './signed-in.mjs'

export default async (ctx) => {
  const { page, base, shot, check } = ctx
  await signedIn(ctx)
  const run = Date.now().toString(36)
  const path = `/links-${run}`
  await page.goto(`${base}/admin/cms/pages`)
  await page.getByRole('button', { name: 'New page' }).click()
  await page.getByRole('dialog').getByRole('button', { name: /^Blank page/ }).click()
  await page.waitForURL(/\/admin\/cms\/pages\/[0-9a-f-]{36}/)
  const id = page.url().split('/').pop()
  const live = page.getByRole('link', { name: 'View live' })
  const draft = page.getByRole('link', { name: 'View draft' })

  await page.getByRole('textbox', { name: 'Path' }).fill(path)
  await page.getByRole('checkbox', { name: 'English' }).click()
  await page.getByRole('textbox', { name: 'SEO title' }).fill(`Links ${run}`)
  await page.getByRole('button', { name: 'Save draft' }).click()
  await page.getByRole('status').filter({ hasText: 'Draft saved.' }).waitFor()
  await draft.waitFor()
  check((await live.count()) === 0, 'never published: no View live')
  check(
    (await draft.getAttribute('href')) === `${base}/site/?preview=${id}&locale=en`,
    `View draft href ${await draft.getAttribute('href')}`,
  )
  await shot('draft-only')

  await page.getByRole('button', { name: 'Publish', exact: true }).click()
  await page.getByRole('status').filter({ hasText: 'Published.' }).waitFor()
  await live.waitFor()
  check(
    (await live.getAttribute('href')) === `${base}/site${path}?locale=en` &&
      (await live.getAttribute('target')) === '_blank',
    `View live href ${await live.getAttribute('href')}, new tab`,
  )
  await shot('published')

  const liveOpened = page.waitForEvent('popup')
  await live.click()
  const liveTab = await liveOpened
  await liveTab.locator('main[data-live="page"]').waitFor({ state: 'attached' })
  check(liveTab.url() === `${base}/site${path}?locale=en`, `View live rendered the published page at ${liveTab.url()}`)
  await liveTab.close()

  const opened = page.waitForEvent('popup')
  await draft.click()
  const tab = await opened
  await tab.waitForLoadState()
  check(tab.url() === `${base}/site/?preview=${id}&locale=en`, `View draft opened ${tab.url()}`)
  check((await tab.locator('iframe').count()) === 0 && tab.url() !== page.url(), 'draft tab has no editor chrome')
  await tab.close()

  await page.setViewportSize({ width: 390, height: 800 })
  await shot('phone')
  await page.setViewportSize({ width: 1280, height: 800 })

  await page.getByRole('button', { name: 'More actions' }).click()
  await page.getByRole('menuitem', { name: 'Delete' }).waitFor()
  await shot('more-actions')
  await page.getByRole('menuitem', { name: 'Unpublish' }).click()
  const unpublish = page.waitForResponse((r) => r.url().includes(`/api/cms/pages/${id}/unpublish`))
  await page.getByRole('dialog').getByRole('button', { name: 'Unpublish' }).click()
  check((await unpublish).status() === 200, 'Unpublish through More actions: POST .../unpublish 200')
  await live.waitFor({ state: 'detached' })
  check(true, 'unpublished: View live gone')
  await shot('unpublished')

  const made = await page.request.post(`${base}/api/cms/collections/posts/items`, {
    headers: { origin: base },
    data: { locales: {}, data: { title: { en: `Post ${run}` } } },
  })
  check(made.status() === 200, `create post: POST .../collections/posts/items ${made.status()}`)
  const post = await made.json()
  await page.goto(`${base}/admin/cms/items/${post.id}`)
  await draft.waitFor()
  const postOpened = page.waitForEvent('popup')
  await draft.click()
  const postTab = await postOpened
  await postTab.getByRole('heading', { name: `Post ${run}` }).waitFor()
  check(
    postTab.url() === `${base}/site/?preview=${post.id}&locale=en&collection=posts`,
    `post View draft rendered the saved draft at ${postTab.url()}`,
  )
  await postTab.screenshot({ path: `${process.env.EVIDENCE_DIR ?? '.'}/post-draft-tab.png` })
  await postTab.close()
  await shot('post-header')
}
