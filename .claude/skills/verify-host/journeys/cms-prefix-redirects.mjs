import signedIn from './signed-in.mjs'

export default async (ctx) => {
  const { page, base, shot, check } = ctx
  await signedIn(ctx)
  const run = Date.now().toString(36)
  const blog = `/blog-${run}`
  const news = `/news-${run}`
  const api = (method, path, data) =>
    page.request.fetch(`${base}/api/cms${path}`, { method, data, headers: { Origin: base } })
  const resolve = async (path) => {
    const response = await api('GET', `/resolve?path=${encodeURIComponent(path)}`)
    return { body: await response.json(), headers: response.headers() }
  }
  const expectTarget = async (path, to) => {
    const { body } = await resolve(path)
    const got = body.kind === 'redirect' ? body.to : body.kind
    check(got === to, `${path} resolves to ${got}`)
  }

  await page.goto(`${base}/admin/cms/redirects`)
  const add = async (from, to) => {
    await page.getByRole('button', { name: 'New redirect' }).click()
    const dialog = page.getByRole('dialog')
    await dialog.getByRole('textbox', { name: 'From path' }).fill(from)
    await dialog.getByRole('textbox', { name: 'To path' }).fill(to)
    return dialog
  }
  const save = async (dialog) => {
    const answer = page.waitForResponse(
      (r) => r.url().endsWith('/api/cms/redirects') && r.request().method() === 'POST',
    )
    await dialog.getByRole('button', { name: 'Save' }).click()
    return (await answer).status()
  }

  let dialog = await add(`${blog}/*`, `${news}/*`)
  await dialog.getByText('End it with "/*"').waitFor()
  await shot('form-with-help')
  check((await save(dialog)) === 200, 'form saves the prefix redirect: POST /redirects 200')
  await page.getByRole('status').filter({ hasText: 'Redirect saved.' }).waitFor()

  dialog = await add(`${news}/*`, `${blog}/*`)
  check((await save(dialog)) === 409, 'the way back is refused: POST /redirects 409')
  await dialog.getByRole('alert').filter({ hasText: 'would loop' }).waitFor()
  await shot('loop-refused')
  await dialog.getByRole('button', { name: 'Cancel' }).click()
  const discard = page.getByRole('button', { name: /discard/i })
  await discard.or(page.getByRole('button', { name: 'New redirect' })).first().waitFor()
  if (await discard.isVisible()) await discard.click()
  await dialog.waitFor({ state: 'detached' })

  const csv = [
    'from,to,status',
    `/testimonials-${run}/*,/reviews-${run},302`,
    `${blog}/exact,/exact-${run},`,
    `${blog}/tag/*,/tags-${run}/*?from=blog,`,
    `/bad-${run}/*/x,/y,`,
  ].join('\n')
  await page.locator('input[type="file"]').setInputFiles({
    name: 'redirects.csv',
    mimeType: 'text/csv',
    buffer: Buffer.from(csv),
  })
  await page.getByText('Import finished: 3 created, 0 skipped, 1 with errors.').waitFor()
  check(true, 'CSV import: 3 created, 1 row refused')

  await page.getByPlaceholder('Search').fill(run)
  await page.getByRole('row').filter({ hasText: `/testimonials-${run}/*` }).waitFor()
  await shot('imported-and-searched')

  await expectTarget(`${blog}/a/b`, `${news}/a/b`)
  await expectTarget(`${blog}/exact`, `/exact-${run}`)
  await expectTarget(`${blog}/tag/x`, `/tags-${run}/x?from=blog`)
  await expectTarget(`/testimonials-${run}/jane/2019`, `/reviews-${run}`)
  await expectTarget(`/testimonials-${run}`, 'not_found')
  await expectTarget(`/testimonials-${run}-old/jane`, 'not_found')
  const old = await resolve(`/testimonials-${run}/jane`)
  check(old.body.status === 302, 'the CSV status 302 is answered')
  check(
    old.headers['cache-control'] === 'public, max-age=0, s-maxage=3600',
    `Cache-Control ${old.headers['cache-control']}`,
  )
  check(old.headers['cache-tag'] === 'cms,cms:routes', `Cache-Tag ${old.headers['cache-tag']}`)

  const path = `${blog}/live`
  const created = await (
    await api('POST', '/pages', {
      locales: {
        en: { path, available: true, seo: { title: `Live ${run}`, description: '', image: null, noindex: false } },
      },
      sections: [],
    })
  ).json()
  const published = await api('POST', `/pages/${created.id}/publish?version=${created.version}`)
  check(published.status() === 200, 'a page below the prefix publishes')
  const live = await resolve(path)
  check(live.body.kind === 'page' && live.body.id === created.id, 'the published page wins over the prefix')
}
