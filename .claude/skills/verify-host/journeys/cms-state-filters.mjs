import signedIn from './signed-in.mjs'

export default async (ctx) => {
  const { page, base, shot, check } = ctx
  await signedIn(ctx)
  const run = Date.now().toString(36)
  const api = async (method, path, data) => {
    const result = await page.request.fetch(`${base}/api/cms${path}`, {
      method,
      headers: { Origin: base },
      ...(data === undefined ? {} : { data }),
    })
    check(result.ok(), `${method} ${path} ${result.status()}`)
    return result.json()
  }
  const [open, hidden, live, closed] = ['open', 'hidden', 'live', 'closed'].map((name) => `${run} ${name}`)
  const titles = [open, hidden, live, closed]
  const locale = (parent, title, noindex, available = true) => ({
    path: `${parent}/${title.replace(' ', '-')}`,
    available,
    seo: { title, description: '', image: null, noindex },
  })
  const seed = async (create, document, parent, body) => {
    const add = (title, locales) => api('POST', create, { locales, ...body(title) })
    await add(open, { en: locale(parent, open, false) })
    await add(hidden, { en: locale(parent, hidden, false), it: locale(parent, hidden, true) })
    const { id, version } = await add(live, { en: locale(parent, live, true) })
    await api('POST', `${document}/${id}/publish?version=${version}`)
    await add(closed, { en: locale(parent, closed, false), it: locale(parent, closed, true, false) })
  }
  await seed('/pages', '/pages', '/state', () => ({ sections: [] }))
  await seed('/collections/posts/items', '/items', '/blog', (title) => ({ data: { title: { en: title } } }))

  const visible = async (expected) => {
    for (const title of titles) {
      const row = page.getByRole('row').filter({ hasText: title })
      if (expected.includes(title)) await row.waitFor()
      else await row.waitFor({ state: 'detached' })
    }
    check(true, `list shows ${expected.join(', ') || 'none'} of ${titles.join(', ')}`)
  }
  const pick = async (filter, option) => {
    await page.locator(`[aria-haspopup="listbox"][aria-label="${filter}"]`).click()
    await page.getByRole('option', { name: option, exact: true }).click()
  }
  const drive = async (path, name) => {
    await page.goto(`${base}/admin/cms/${path}`)
    await page.getByRole('textbox', { name: 'Search' }).fill(run)
    await visible(titles)
    await pick('Search engines', 'Hidden')
    await visible([hidden, live])
    await shot(`${name}-hidden`)
    await pick('Status', 'Draft')
    await visible([hidden])
    await shot(`${name}-hidden-drafts`)
    await pick('Search engines', 'Not hidden')
    await visible([open, closed])
    await pick('Search engines', 'Hidden')
    await pick('Status', 'Published')
    await visible([live])
  }

  await drive('pages', 'pages')
  const sent = page.waitForResponse((r) => {
    const query = new URL(r.url()).searchParams
    return query.get('status') === 'published' && query.get('noindex') === 'true'
  })
  await drive('collections/posts', 'posts')
  const response = await sent
  check(response.status() === 200, `GET ${new URL(response.url()).search} ${response.status()}`)
}
