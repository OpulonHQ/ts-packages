import signedIn from './signed-in.mjs'

export default async (ctx) => {
  const { page, base, shot, check } = ctx
  await signedIn(ctx)
  const run = Date.now().toString(36)
  const secret = `SECRET-${run}`
  const uuid = () => crypto.randomUUID()
  const api = async (method, path, data) => {
    const response = await page.request.fetch(`${base}/api/cms${path}`, {
      method,
      data,
      headers: { Origin: base },
    })
    check(response.status() === 200, `${method} /api/cms${path} ${response.status()}`)
    return response.json()
  }
  const publish = async (path) => {
    const { version } = await api('GET', path)
    return api('POST', `${path}/publish?version=${version}`)
  }
  const read = async (path) => {
    const response = await fetch(`${base}/api/cms${path}`)
    return { status: response.status, tag: response.headers.get('cache-tag') ?? '', text: await response.text() }
  }
  const clean = async (path, expected) => {
    const { status, tag, text } = await read(path)
    check(status === 200 && text.includes(expected), `signed out, ${path} answers ${expected}`)
    const found = [secret, 'supplier', 'internalNote', 'importKey', 'bookingLink', 'discounts', target].filter(
      (trace) => (text + tag).includes(trace),
    )
    check(found.length === 0, `signed out, ${path} holds no private name, value or tag (${found.join(', ')})`)
  }
  const locale = (path) => ({
    path,
    available: true,
    seo: { title: '', description: '', image: null, noindex: false },
  })
  const target = uuid()

  const pagePath = `/private-${run}`
  const created = await api('POST', '/pages', {
    locales: { en: locale(pagePath) },
    sections: [
      {
        id: uuid(),
        type: 'cards',
        data: { cards: [{ id: uuid(), data: { title: { en: `Card ${run}` }, supplier: { en: 'old' } } }] },
      },
    ],
  })
  await page.setViewportSize({ width: 1440, height: 1000 })
  await page.goto(`${base}/admin/cms/pages/${created.id}`)
  const supplier = page.getByRole('textbox', { name: 'Supplier' }).locator('visible=true')
  await supplier.waitFor()
  await page.getByText('Not public · English').locator('visible=true').waitFor()
  await supplier.fill(secret)
  await shot('page-list-item-private-field')
  await page.getByRole('button', { name: 'Publish', exact: true }).click()
  await page.getByText('Published.').first().waitFor()
  check(
    (await api('GET', `/pages/${created.id}`)).published.sections[0].data.cards[0].data.supplier.en === secret,
    'the Admin API reads the private value the editor published',
  )
  await clean(`/resolve?path=${pagePath}`, `Card ${run}`)
  check(!JSON.stringify(await api('GET', `/pages/${created.id}/preview`)).includes(secret), 'the page preview leaves it out')

  const testimonial = await api('POST', '/collections/testimonials/items', {
    locales: {},
    data: { quote: { en: `Quote ${run}` }, author: `Author ${run}`, importKey: secret },
  })
  await publish(`/items/${testimonial.id}`)
  await page.goto(`${base}/admin/cms/items/${testimonial.id}`)
  await page.getByRole('textbox', { name: 'Import key' }).waitFor()
  await shot('item-import-key')
  await clean(`/collections/testimonials?ids=${testimonial.id}`, `Quote ${run}`)

  const postPath = `/private-post-${run}`
  const post = await api('POST', '/collections/posts/items', {
    locales: { en: locale(postPath) },
    data: { title: { en: `Post ${run}` }, internalNote: { en: secret } },
  })
  await publish(`/items/${post.id}`)
  await clean(`/resolve?path=${postPath}`, `Post ${run}`)
  await clean(`/collections/posts?ids=${post.id}`, `Post ${run}`)
  check(!JSON.stringify(await api('GET', `/items/${post.id}/preview`)).includes(secret), 'the item preview leaves it out')

  const settings = await api('GET', '/settings')
  await api('PUT', `/settings/draft?version=${settings.version}`, {
    data: {
      ...settings.draft.data,
      phone: `Phone ${run}`,
      bookingLink: { type: 'page', id: target },
      discounts: [{ id: uuid(), data: { code: secret, price: 90 } }],
    },
  })
  await publish('/settings')
  await page.goto(`${base}/admin/cms/settings`)
  await page.getByRole('textbox', { name: 'Code' }).waitFor()
  await page.setViewportSize({ width: 1440, height: 2000 })
  await shot('settings-private-link-and-list')
  await clean('/site', `Phone ${run}`)
  check(!JSON.stringify(await api('GET', '/settings/preview')).includes(secret), 'the settings preview leaves it out')

  const unknown = await read('/collections/testimonials?sort=nothing:asc')
  const refused = await read('/collections/testimonials?sort=importKey:asc')
  check(refused.status === 400 && refused.text === unknown.text, 'sort by a private field answers like an unknown one')
  for (const path of ['/sitemap.xml', '/sitemaps/cms.pages.xml', '/sitemaps/cms.items.posts.xml'])
    await clean(path, '<?xml')
}
