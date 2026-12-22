import signedIn from './signed-in.mjs'

export default async (ctx) => {
  const { page, base, shot, check } = ctx
  await signedIn(ctx)
  const run = Date.now().toString(36)
  const api = async (method, path, data) => {
    const answer = await page.request.fetch(`${base}/api/cms${path}`, {
      method,
      headers: { Origin: base },
      ...(data === undefined ? {} : { data }),
    })
    return { status: answer.status(), body: await answer.json().catch(() => undefined) }
  }
  const doc = (key) => ({ locales: {}, data: { name: { en: `${run} ${key}` }, key } })
  const create = (key) => api('POST', '/collections/topics/items', doc(key))
  const version = async (id) => (await api('GET', `/items/${id}`)).body.version
  const save = async (id, key) => api('PUT', `/items/${id}/draft?version=${await version(id)}`, doc(key))
  const publish = async (id) => api('POST', `/items/${id}/publish?version=${await version(id)}`)
  const answers = ({ status, body }, code, reason, what) =>
    check(
      status === code && body?.reason === reason,
      `${what}: ${status} ${body?.reason ?? ''} ${body?.message ?? ''}`,
    )

  const first = (await create(`${run}-first`)).body.id
  answers(await publish(first), 200, undefined, 'publish a topic with a valid key')
  answers(await create('Not A Slug'), 400, 'pattern', 'create with a wrong key')
  answers(await save(first, 'not-a-slug-'), 400, 'pattern', 'save with a wrong key')
  answers(await create(`${run}-first`), 409, 'value_taken', 'create with a taken key')
  answers(await save(first, `${run}-second`), 200, undefined, 'save another key')
  answers(await create(`${run}-first`), 409, 'value_taken', 'create with a key that is only published')
  answers(await publish(first), 200, undefined, 'publish the other key')
  const holder = await create(`${run}-first`)
  answers(holder, 200, undefined, 'create with the freed key')
  const raced = await Promise.all(Array.from({ length: 8 }, () => create(`${run}-race`)))
  const statuses = raced.map(({ status }) => status).sort().join(' ')
  check(statuses === '200 409 409 409 409 409 409 409', `eight parallel creates: ${statuses}`)

  await page.goto(`${base}/admin/cms/items/${first}`)
  const key = page.getByRole('textbox', { name: 'URL key' })
  const refused = async (value, message, name) => {
    await key.fill(value)
    await page.getByRole('button', { name: 'Save draft' }).click()
    await page.getByRole('alert').filter({ hasText: message }).waitFor()
    check((await key.inputValue()) === value, `"${value}" stays on screen under "${message}"`)
    await shot(name)
  }
  await refused('Child Custody', 'URL key: Use lowercase letters, digits and dashes.', 'pattern')
  await refused(`${run}-first`, 'URL key: Another item already has this value.', 'taken')
  await key.fill(`${run}-third`)
  await page.getByRole('button', { name: 'Save draft' }).click()
  await page.getByRole('status').filter({ hasText: 'Draft saved.' }).waitFor()
  const stored = (await api('GET', `/items/${first}`)).body.draft.data.key
  check(stored === `${run}-third`, `a free key is stored: ${stored}`)
  await shot('saved')

  const revisions = (await api('GET', `/items/${first}/revisions`)).body.rows
  answers(
    await api(
      'POST',
      `/items/${first}/revisions/${revisions.at(-1).id}/restore?version=${await version(first)}`,
    ),
    409,
    'value_taken',
    'restore a revision whose key is taken',
  )
  await page.getByRole('button', { name: 'View revision' }).last().click()
  await page.getByRole('button', { name: 'Restore to draft' }).click()
  await page.getByRole('dialog').getByRole('button', { name: 'Restore to draft' }).click()
  await page.getByRole('alert').filter({ hasText: 'URL key: Another item already has this value.' }).waitFor()
  check(true, 'the refused restore names the field and the rule')
  await shot('restore-refused')
}
