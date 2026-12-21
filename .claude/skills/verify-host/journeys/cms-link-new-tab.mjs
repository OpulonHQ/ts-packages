import signedIn from './signed-in.mjs'

export default async (ctx) => {
  const { page, base, shot, check } = ctx
  await signedIn(ctx)
  const run = Date.now().toString(36)
  const href = 'https://example.test/x'
  const plain = `<p><a href="${href}">word</a></p>`
  const newTab = `<p><a target="_blank" rel="noopener noreferrer" href="${href}">word</a></p>`
  const api = async (method, path, data) => {
    const response = await page.request.fetch(`${base}/api/cms${path}`, { method, data, headers: { Origin: base } })
    check(response.status() === 200, `${method} /api/cms${path} ${response.status()}`)
    return response.json()
  }
  const created = await api('POST', '/pages', {
    locales: { en: { path: `/new-tab-${run}`, available: true, seo: { title: `New tab ${run}`, description: '', image: null, noindex: false } } },
    sections: [
      {
        id: crypto.randomUUID(),
        type: 'rich_text',
        data: { body: { en: `<p><a href="${href}" target="_top" rel="opener">word</a></p>` } },
      },
    ],
  })
  const stored = (answer) => answer.draft.sections[0].data.body.en
  check(stored(created) === plain, `another target and a sent rel are dropped on save: ${stored(created)}`)

  await page.setViewportSize({ width: 1440, height: 900 })
  await page.goto(`${base}/admin/cms/pages/${created.id}`)
  const body = page.locator('.ProseMirror[aria-label="Text"]').first()
  await body.locator('a').waitFor()
  check((await body.locator('a').evaluate((el) => el.outerHTML)) === `<a href="${href}">word</a>`, 'the editor shows a stored plain link without target or rel')
  const toolbar = body.locator('xpath=ancestor::*[.//button[@aria-label="Link"]][1]')
  const toggle = page.getByRole('switch', { name: 'Open in new tab' })
  const save = async () => {
    const saved = page.waitForResponse((r) => r.url().includes(`/api/cms/pages/${created.id}`) && r.request().method() !== 'GET')
    await page.getByRole('button', { name: 'Save draft' }).click()
    const response = await saved
    check(response.status() === 200, `Save draft: ${response.request().method()} ${response.status()}`)
    await page.getByRole('status').filter({ hasText: 'Draft saved.' }).first().waitFor()
    return stored(await api('GET', `/pages/${created.id}`))
  }
  const openPopover = async () => {
    await body.locator('a').click()
    await toolbar.getByRole('button', { name: 'Link' }).click()
    await toggle.waitFor()
  }

  await openPopover()
  check((await toggle.getAttribute('aria-checked')) === 'false', 'the switch is off for a plain link')
  await shot('switch-off')
  await toggle.click()
  await shot('switch-on')
  await page.getByRole('button', { name: 'Apply' }).click()
  const on = await save()
  check(on === newTab, `saved with the switch on: ${on}`)

  await page.reload()
  await body.locator('a').waitFor()
  await openPopover()
  check((await toggle.getAttribute('aria-checked')) === 'true', 'after a reload the switch shows the stored new-tab state')
  check((await page.getByRole('textbox', { name: 'Link' }).inputValue()) === href, 'the popover shows the stored URL')
  await shot('reloaded-on')
  await toggle.click()
  await page.getByRole('button', { name: 'Apply' }).click()
  const off = await save()
  check(off === plain, `saved with the switch off: ${off}`)

  await page.setViewportSize({ width: 390, height: 800 })
  await openPopover()
  await shot('phone')
}
