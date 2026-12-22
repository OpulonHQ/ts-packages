import signedIn from './signed-in.mjs'

export default async (ctx) => {
  const { page, base, shot, check } = ctx
  await signedIn(ctx)
  const run = Date.now().toString(36)
  const api = (method, path, data) =>
    page.request.fetch(`${base}/api/cms${path}`, {
      method,
      headers: { Origin: base },
      ...(data === undefined ? {} : { data }),
    })
  for (const [name, data] of [
    ['B', { position: 10, online: true }],
    ['D', {}],
    ['C', { position: 2, online: false }],
    ['A', { position: 5 }],
  ]) {
    const created = await api('POST', '/collections/topics/items', {
      locales: {},
      data: { name: { en: `${run} ${name}` }, ...data },
    })
    check(created.ok(), `create topic ${name} ${JSON.stringify(data)}: ${created.status()}`)
  }

  const listed = async (query) => {
    const answer = await api('GET', `/collections/topics/items?search=${run}${query}`)
    check(answer.status() === 200, `GET topics${query} ${answer.status()}`)
    return (await answer.json()).rows.map((row) => row.title.split(' ')[1]).join('')
  }
  for (const [query, expected] of [
    ['', 'CABD'],
    ['&sort=position:desc', 'BACD'],
    ['&sort=title&direction=asc', 'ABCD'],
    ['&sort=updatedAt', 'ACDB'],
    ['&filter=online:true', 'B'],
    ['&filter=online:false', 'CAD'],
  ]) {
    const got = await listed(query)
    check(got === expected, `topics${query || ' without a sort'} lists ${got}`)
  }
  for (const [collection, sort] of [
    ['topics', 'online:asc'],
    ['posts', 'date:asc'],
  ]) {
    const refused = await api('GET', `/collections/${collection}/items?sort=${sort}`)
    check(refused.status() === 400, `${collection} sort=${sort}: ${refused.status()} ${await refused.text()}`)
  }

  const shows = async (expected, what) => {
    await page.waitForFunction(
      ([prefix, wanted]) =>
        [...document.querySelectorAll('tbody tr')]
          .map((row) => row.textContent.split(`${prefix} `)[1]?.[0] ?? '?')
          .join('') === wanted,
      [run, expected],
    )
    check(true, `${what} shows ${expected}`)
  }
  const pick = async (option) => {
    await page.locator('[aria-haspopup="listbox"][aria-label="Online"]').click()
    await page.getByRole('option', { name: option, exact: true }).click()
  }

  await page.goto(`${base}/admin/cms/collections/topics`)
  await page.getByRole('textbox', { name: 'Search' }).fill(run)
  await shows('CABD', 'the opened list')
  await shot('topics-by-position')
  await page.getByRole('columnheader', { name: 'Title' }).getByRole('button').click()
  await shows('ABCD', 'a click on Title')
  await shot('topics-by-title')
  await pick('Yes')
  await shows('B', 'Online = Yes')
  await shot('topics-online')
  await pick('No')
  await shows('ACD', 'Online = No')
  await shot('topics-offline')
}
