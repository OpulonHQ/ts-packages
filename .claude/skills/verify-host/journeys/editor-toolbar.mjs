import signedIn from './signed-in.mjs'

export default async (ctx) => {
  const { page, base, shot, check } = ctx
  await signedIn(ctx)
  const run = Date.now().toString(36)
  const api = async (method, path, data) => {
    const response = await page.request.fetch(`${base}/api/cms${path}`, { method, data, headers: { Origin: base } })
    check(response.status() === 200, `${method} /api/cms${path} ${response.status()}`)
    return response.json()
  }
  const long = Array.from({ length: 80 }, (_, i) => `<p>Paragraph ${i}</p>`).join('')
  const post = await api('POST', '/collections/posts/items', { locales: {}, data: { title: { en: `Toolbar ${run}` }, body: { en: long } } })
  const created = await api('POST', '/pages', {
    locales: { en: { path: `/toolbar-${run}`, available: true, seo: { title: `Toolbar ${run}`, description: '', image: null, noindex: false } } },
    sections: [{ id: crypto.randomUUID(), type: 'rich_text', data: { body: { en: long } } }],
  })

  const measure = (editable) =>
    editable.evaluate((el) => {
      const toolbar = el.closest('[data-slot="root"]').querySelector('[role="toolbar"]')
      let scroller = el.parentElement
      while (getComputedStyle(scroller).overflowY !== 'auto') scroller = scroller.parentElement
      scroller.scrollTop = 1500
      const bar = toolbar.getBoundingClientRect()
      const buttons = [...toolbar.querySelectorAll('button')].map((b) => b.getBoundingClientRect())
      return {
        scrolled: scroller.scrollTop,
        gap: Math.round(bar.top - scroller.getBoundingClientRect().top),
        inside: buttons.every((b) => b.left >= bar.left && b.right <= bar.right + 1),
        rows: new Set(buttons.map((b) => Math.round(b.top))).size,
        count: buttons.length,
      }
    })

  await page.setViewportSize({ width: 1600, height: 900 })
  await page.goto(`${base}/admin/cms/items/${post.id}`)
  const body = page.locator('.ProseMirror[aria-label="Body"]').first()
  await body.waitFor()
  const item = await measure(body)
  check(item.scrolled === 1500 && item.gap === 0, `collection item: scrolled ${item.scrolled}px, the toolbar sits ${item.gap}px from the top of the scroll area`)
  check(await page.getByRole('button', { name: 'Bold' }).first().isVisible(), 'collection item: Bold is visible after scrolling')
  await shot('item-scrolled')

  await page.goto(`${base}/admin/cms/pages/${created.id}`)
  const text = page.locator('.ProseMirror[aria-label="Text"]').first()
  await text.waitFor()
  const section = await measure(text)
  check(section.gap === 0, `page section: the toolbar sits ${section.gap}px from the top of the scroll area after scrolling ${section.scrolled}px`)
  check(section.inside, `page section: all ${section.count} toolbar buttons are inside the toolbar, on ${section.rows} row(s)`)
  await shot('page-scrolled')

  const handle = page.getByRole('separator', { name: undefined }).filter({ has: page.locator('xpath=self::*[@aria-orientation="vertical"]') }).first()
  const column = text.locator('xpath=ancestor::section[1]')
  const width = async () => Math.round((await column.boundingBox()).width)
  const before = await width()
  const box = await handle.boundingBox()
  await page.mouse.move(box.x + 2, 450)
  await page.mouse.down()
  await page.mouse.move(box.x - 198, 450, { steps: 5 })
  await page.mouse.up()
  const after = await width()
  check(after - before === 200, `dragging the handle 200px left widens the inputs column from ${before}px to ${after}px`)
  await shot('page-widened')
  await page.reload()
  await text.waitFor()
  check((await width()) === after, `after a reload the inputs column is still ${await width()}px`)
  await handle.dblclick()
  check((await width()) === before, `a double-click resets the column to ${await width()}px`)
}
