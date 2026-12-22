import type { Router } from 'vue-router'
import { expect, onTestFinished, test, vi } from 'vitest'
import { useTestDatabase } from '../../../test/postgres/index.ts'
import { hostMessages } from '../admin/messages.ts'
import { adminModules } from '../admin/modules.ts'
import { demoAdmin } from '../modules/demo/admin.ts'
import { useAdminLifetime } from './admin-lifetime.ts'
import { makeHost, seedUser, sqlQuery, tokenFrom } from './support/users.ts'

// Runs in the `admin` vitest project: the users screens in happy-dom, against the real Worker.
const lifetime = useAdminLifetime()
const db = useTestDatabase()
const host = lifetime.track(makeHost(() => db.url, { buildId: 'b1' }))

let unmountPrevious = () => {}
function mountAdmin(path: string, jar = { cookie: '' }, fetch = host.browserFetch(jar)) {
  unmountPrevious()
  const text = lifetime.mount(path, { buildId: 'b1', fetch })
  unmountPrevious = text.unmount
  return { jar, text }
}

const inputs = () => [...document.querySelectorAll('input')]

/** Types into the screen's inputs in order and submits its form. */
async function fill(values: ReadonlyArray<string>) {
  await expect.poll(() => inputs().length).toBe(values.length)
  values.forEach((value, i) => {
    const input = inputs()[i]!
    input.value = value
    input.dispatchEvent(new Event('input'))
  })
  document.querySelector<HTMLButtonElement>('button[type="submit"]')!.click()
}

test('signs in on the sign-in screen, lands on the requested page, and signs out', async () => {
  const user = await seedUser(db.url, { name: 'Sára', permissions: ['demo.notes.view'] })
  const admin = mountAdmin('/admin/demo/notes')
  await expect.poll(() => location.pathname).toBe('/admin/sign-in')

  await fill([user.email, 'wrong password'])
  await expect.poll(admin.text).toContain('The email or password is wrong.')
  expect(admin.jar.cookie).toBe('')

  await fill([user.email, user.password])
  await expect.poll(admin.text).toContain('hello from demo')
  expect(location.pathname).toBe('/admin/demo/notes')
  expect(admin.text()).toContain('Sára')
  const session = admin.jar.cookie
  expect(session).toMatch(/session_token=/)

  document
    .querySelector<HTMLElement>('[aria-label="User menu"]')!
    .dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }))
  const signOut = () =>
    [...document.querySelectorAll<HTMLElement>('[role="menuitem"]')].find(
      (el) => el.textContent === 'Sign out',
    )
  await expect.poll(signOut).toBeDefined()
  signOut()!.click()
  await expect.poll(() => location.pathname).toBe('/admin/sign-in')
  expect(admin.jar.cookie).toBe('')
  expect((await host.request('GET', '/me', { cookie: session })).status).toBe(401)
})

test('an invitee opens the emailed link, sets a password and is signed in', async () => {
  const owner = await seedUser(db.url, { superAdmin: true })
  await host.request('POST', '/users/invitations', {
    cookie: await host.signIn(owner.email, owner.password),
    body: { email: 'ines@example.test', roleIds: [] },
  })
  const token = tokenFrom(host.mailer.sent.at(-1)!.html)

  const admin = mountAdmin(`/admin/accept-invitation#token=${encodeURIComponent(token)}`)
  await expect.poll(admin.text).toContain('You are invited as ines@example.test.')
  expect(location.hash).toBe('')
  await fill(['Inés', 'ines password 1', 'ines password 2'])
  await expect.poll(admin.text).toContain('The passwords do not match.')
  await fill(['Inés', 'ines password 1', 'ines password 1'])
  await expect.poll(() => location.pathname).toBe('/admin/')
  await expect.poll(admin.text).toContain('Inés')
})

test('an invalid invitation link says so', async () => {
  const admin = mountAdmin('/admin/accept-invitation#token=made-up')
  await expect.poll(admin.text).toContain('This invitation is invalid, used or expired.')
  expect(inputs()).toHaveLength(0)
})

test('a forgotten password is reset through the emailed link', async () => {
  const user = await seedUser(db.url)
  const admin = mountAdmin('/admin/forgot-password')
  await fill([user.email])
  await expect.poll(admin.text).toContain('If the address belongs to a user')
  const token = tokenFrom(host.mailer.sent.at(-1)!.html)
  admin.jar.cookie = ''

  const reset = mountAdmin(`/admin/reset-password#token=${encodeURIComponent(token)}`)
  await fill(['fresh password 1', 'fresh password 1'])
  await expect.poll(reset.text).toContain('Your password is set.')
  await host.signIn(user.email, 'fresh password 1')
})

const button = (label: string, root: ParentNode = document) =>
  [...root.querySelectorAll('button')].find((b) => b.textContent?.trim() === label)
const bar = () => document.querySelector('[role="region"][aria-label="Unsaved changes"]')
const saveFromBar = async () => {
  await expect.poll(() => bar() && button('Save', bar()!)?.disabled).toBe(false)
  button('Save', bar()!)!.click()
}
/** Clicks the checkbox whose label reads `label`. */
function check(label: string) {
  const target = [...document.querySelectorAll('label')].find(
    (l) => l.textContent?.trim() === label,
  )?.htmlFor
  if (!target) throw new Error(`no checkbox labelled ${label}`)
  document.getElementById(target)!.click()
}
function type(name: string, value: string) {
  const input = document.querySelector<HTMLInputElement>(`input[name="${name}"]`)!
  input.value = value
  input.dispatchEvent(new Event('input'))
}
const row = (text: string) =>
  [...document.querySelectorAll<HTMLElement>('tbody tr')].find((tr) =>
    tr.textContent?.includes(text),
  )

test('a Super admin reaches every composed admin screen', async () => {
  const owner = await seedUser(db.url, { superAdmin: true })
  const me = await host.me(await host.signIn(owner.email, owner.password))
  const needed = adminModules.flatMap((m) =>
    m.routes.flatMap((r) => (r.permission ? [r.permission] : [])),
  )
  expect(needed).toEqual(
    expect.arrayContaining(['emails.templates.manage', 'users.manage', 'users.roles.manage']),
  )
  expect(me.permissions).toEqual(expect.arrayContaining(needed))
})

test('the roles screen offers a host permission under its own heading, with the host label', async () => {
  const owner = await seedUser(db.url, { superAdmin: true })
  const jar = { cookie: await host.signIn(owner.email, owner.password) }
  unmountPrevious()
  const text = lifetime.mount('/admin/roles', {
    buildId: 'b1',
    fetch: host.browserFetch(jar),
    messages: hostMessages,
  })
  unmountPrevious = text.unmount
  await expect.poll(text).toContain('Super admin')
  button('New role')!.click()
  await expect.poll(text).toContain('View orders')
  const legends = [...document.querySelectorAll('legend')].map((l) => l.textContent)
  expect(legends).toContain('Shop')
  expect(legends).toContain('Field notes')
  expect(legends).not.toContain('Demo')
  type('name', 'Order desk')
  check('View orders')
  button('Save')!.click()
  await expect.poll(text).toContain('The role is saved.')
  const roles = (await host.request('GET', '/users/roles', { cookie: jar.cookie })).body as {
    roles: ReadonlyArray<{ name: string; permissions: ReadonlyArray<string> }>
  }
  expect(roles.roles.find((r) => r.name === 'Order desk')?.permissions).toEqual([
    'shop.orders.view',
  ])
})

test('creates a role from labelled permissions and assigns it on the user screen', async () => {
  const owner = await seedUser(db.url, { superAdmin: true })
  const member = await seedUser(db.url, { name: 'Milan Member', permissions: [] })
  const jar = { cookie: await host.signIn(owner.email, owner.password) }

  const roles = mountAdmin('/admin/roles', jar)
  await expect.poll(roles.text).toContain('Super admin')
  button('New role')!.click()
  await expect.poll(roles.text).toContain('View the email log')
  type('name', 'Mail watchers')
  check('View the email log')
  button('Save')!.click()
  await expect.poll(roles.text).toContain('The role is saved.')

  const users = mountAdmin('/admin/users', jar)
  await expect.poll(() => row('Milan Member')).toBeDefined()
  row('Milan Member')!.click()
  await expect.poll(() => location.pathname).toBe(`/admin/users/${member.id}`)
  await expect.poll(users.text).toContain('Mail watchers')
  check('Mail watchers')
  await saveFromBar()
  await expect.poll(users.text).toContain('The roles are saved.')
  await expect.poll(bar).toBeNull()
  const cookie = await host.signIn(member.email, member.password)
  expect((await host.me(cookie)).permissions).toEqual(['emails.log.view'])

  button('Deactivate')!.click()
  await expect.poll(() => button('Deactivate the user')).toBeDefined()
  button('Deactivate the user')!.click()
  await expect.poll(users.text).toContain('This user is deactivated')
  expect((await host.request('GET', '/me', { cookie })).status).toBe(401)
})

test('a user manager edits a name and email on the user screen and is told when the email is taken', async () => {
  const owner = await seedUser(db.url, { superAdmin: true })
  const member = await seedUser(db.url, { name: 'Ema Before', permissions: [] })
  const jar = { cookie: await host.signIn(owner.email, owner.password) }
  const admin = mountAdmin(`/admin/users/${member.id}`, jar)
  await expect.poll(() => button('Save the name and email')).toBeDefined()

  type('email', owner.email)
  button('Save the name and email')!.click()
  await expect.poll(admin.text).toContain('Another user already has this email.')

  const email = `ema-${member.id.slice(0, 8)}@example.test`
  await expect
    .poll(() => document.querySelector<HTMLInputElement>('input[name="email"]')?.disabled)
    .toBe(false)
  type('name', 'Ema After')
  type('email', email)
  button('Save the name and email')!.click()
  await expect.poll(admin.text).toContain('The name and email are saved.')
  await expect.poll(admin.text).toContain('Edited the name or email of a user')
  expect((await host.me(await host.signIn(email, member.password))).user.name).toBe('Ema After')
})

test('a manager who changes their own email lands on sign-in, and the shell shows their new name before that', async () => {
  const manager = await seedUser(db.url, { name: 'Maja Before', permissions: ['users.manage'] })
  const jar = { cookie: await host.signIn(manager.email, manager.password) }
  const admin = mountAdmin(`/admin/users/${manager.id}`, jar)
  await expect.poll(() => button('Save the name and email')).toBeDefined()
  const userMenu = () => document.querySelector('[aria-label="User menu"]')?.textContent

  type('name', 'Maja After')
  button('Save the name and email')!.click()
  await expect.poll(admin.text).toContain('The name and email are saved.')
  await expect.poll(userMenu).toContain('Maja After')

  await expect
    .poll(() => document.querySelector<HTMLInputElement>('input[name="email"]')?.disabled)
    .toBe(false)
  type('email', `maja-${manager.id.slice(0, 8)}@example.test`)
  button('Save the name and email')!.click()
  await expect.poll(() => location.pathname).toBe('/admin/sign-in')
})

test('the users screen lists open invitations, sends one again and revokes it', async () => {
  const owner = await seedUser(db.url, { superAdmin: true })
  const jar = { cookie: await host.signIn(owner.email, owner.password) }
  const email = `pending-${owner.id.slice(0, 8)}@example.test`
  await host.request('POST', '/users/invitations', {
    cookie: jar.cookie,
    body: { email, roleIds: ['super_admin'] },
  })
  const first = tokenFrom(host.mailer.sent.at(-1)!.html)
  const inspect = async (token: string) =>
    (await host.request('POST', '/users/invitations/inspect', { body: { token } })).status

  const admin = mountAdmin('/admin/users', jar)
  await expect.poll(() => row(email)?.textContent).toContain('Super admin')
  button('Send again', row(email))!.click()
  await expect.poll(admin.text).toContain(`A new invitation to ${email} is on its way.`)
  const second = tokenFrom(host.mailer.sent.at(-1)!.html)
  expect([await inspect(first), await inspect(second)]).toEqual([400, 200])

  await expect.poll(() => button('Revoke', row(email))?.disabled).toBe(false)
  button('Revoke', row(email))!.click()
  await expect.poll(admin.text).toContain(`The invitation to ${email} is revoked.`)
  await expect.poll(() => row(email)).toBeUndefined()
  expect(await inspect(second)).toBe(400)
})

async function openInvitation(wrap = (send: typeof fetch) => send) {
  const owner = await seedUser(db.url, { superAdmin: true })
  const jar = { cookie: await host.signIn(owner.email, owner.password) }
  const email = `link-${owner.id.slice(0, 8)}@example.test`
  await host.request('POST', '/users/invitations', {
    cookie: jar.cookie,
    body: { email, roleIds: [] },
  })
  const admin = mountAdmin('/admin/users', jar, wrap(host.browserFetch(jar)))
  await expect.poll(() => row(email)).toBeDefined()
  return { admin, email, sent: host.mailer.sent.length }
}
const inspectLink = async (link: string) =>
  (
    await host.request('POST', '/users/invitations/inspect', {
      body: { token: decodeURIComponent(link.split('#token=')[1]!) },
    })
  ).status

test('the users screen copies an invitation link to the clipboard without sending an email', async () => {
  const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue()
  onTestFinished(() => writeText.mockRestore())
  const { admin, email, sent } = await openInvitation()

  button('Copy link', row(email))!.click()
  await expect
    .poll(admin.text)
    .toContain(`A new link for ${email} is on the clipboard. No email was sent`)
  expect(writeText).toHaveBeenCalledTimes(1)
  const link = writeText.mock.calls[0]![0]
  expect(link).toContain('/admin/accept-invitation#token=')
  expect(await inspectLink(link)).toBe(200)
  expect(host.mailer.sent).toHaveLength(sent)
  expect(document.querySelector('input[aria-label="Invitation link"]')).toBeNull()
})

test('the users screen shows a copied invitation link once when the clipboard refuses it', async () => {
  const writeText = vi
    .spyOn(navigator.clipboard, 'writeText')
    .mockRejectedValue(new Error('denied'))
  onTestFinished(() => writeText.mockRestore())
  const { admin, email } = await openInvitation()
  const shown = () =>
    document.querySelector<HTMLInputElement>('input[aria-label="Invitation link"]')

  button('Copy link', row(email))!.click()
  await expect.poll(admin.text).toContain(`A new link for ${email} is ready below.`)
  expect(shown()!.readOnly).toBe(true)
  expect(await inspectLink(shown()!.value)).toBe(200)

  await expect.poll(() => button('Revoke', row(email))?.disabled).toBe(false)
  button('Revoke', row(email))!.click()
  await expect.poll(admin.text).toContain(`The invitation to ${email} is revoked.`)
  expect(shown()).toBeNull()
})

function reloadFailsAfter(action: string) {
  const state = { refused: false }
  let acted = false
  const wrap =
    (send: typeof fetch): typeof fetch =>
    async (input, init) => {
      const request = new Request(input, init)
      if (acted && request.method === 'GET' && request.url.endsWith('/users/invitations')) {
        state.refused = true
        return new Response(null, { status: 503 })
      }
      const response = await send(request)
      if (request.url.endsWith(action)) acted = true
      return response
    }
  return { state, wrap }
}

test('the users screen keeps the copy result and says so when the list cannot be reloaded', async () => {
  const writeText = vi
    .spyOn(navigator.clipboard, 'writeText')
    .mockRejectedValue(new Error('denied'))
  onTestFinished(() => writeText.mockRestore())
  const { state, wrap } = reloadFailsAfter('/link')
  const { admin, email } = await openInvitation(wrap)

  button('Copy link', row(email))!.click()
  await expect
    .poll(() => state.refused && button('Copy link', row(email))?.disabled === false)
    .toBe(true)
  expect(admin.text()).toContain(`A new link for ${email} is ready below.`)
  expect(admin.text()).toContain('Something went wrong. Try again.')
  const shown = document.querySelector<HTMLInputElement>('input[aria-label="Invitation link"]')
  expect(await inspectLink(shown!.value)).toBe(200)
})

test('the users screen shows a failed list reload next to the result of sending again', async () => {
  const { state, wrap } = reloadFailsAfter('/resend')
  const { admin, email } = await openInvitation(wrap)

  button('Send again', row(email))!.click()
  await expect
    .poll(() => state.refused && button('Send again', row(email))?.disabled === false)
    .toBe(true)
  expect(admin.text()).toContain(`A new invitation to ${email} is on its way.`)
  expect(admin.text()).toContain('Something went wrong. Try again.')
})

test('the users screen keeps Invite closed while an invitation action is pending', async () => {
  const writeText = vi.spyOn(navigator.clipboard, 'writeText').mockResolvedValue()
  onTestFinished(() => writeText.mockRestore())
  let release = () => {}
  const held = new Promise<void>((resolve) => (release = resolve))
  onTestFinished(() => release())
  const { admin, email } = await openInvitation((send) => async (input, init) => {
    const request = new Request(input, init)
    if (request.url.endsWith('/link')) await held
    return send(request)
  })
  await expect.poll(() => button('Invite')?.disabled).toBe(false)

  button('Copy link', row(email))!.click()
  await expect.poll(() => button('Invite')?.disabled).toBe(true)
  release()
  await expect.poll(admin.text).toContain(`A new link for ${email} is on the clipboard.`)
  await expect.poll(() => button('Invite')?.disabled).toBe(false)
})

test('the role editor deletes a role nobody holds and says why a held role stays', async () => {
  const owner = await seedUser(db.url, { superAdmin: true })
  const member = await seedUser(db.url, { permissions: [] })
  const jar = { cookie: await host.signIn(owner.email, owner.password) }
  const [held] = await sqlQuery<{ role_id: string }>(
    db.url,
    'select role_id from users.user_role where user_id = $1',
    [member.id],
  )
  const created = await host.request('POST', '/users/roles', {
    cookie: jar.cookie,
    body: { name: `Spare ${owner.id.slice(0, 8)}`, permissions: [] },
  })
  const spare = `Spare ${owner.id.slice(0, 8)}`
  const admin = mountAdmin('/admin/roles', jar)
  const remove = async (name: string) => {
    await expect.poll(() => row(name)).toBeDefined()
    row(name)!.click()
    await expect.poll(() => button('Delete')).toBeDefined()
    button('Delete')!.click()
    await expect.poll(() => button('Delete the role')).toBeDefined()
    button('Delete the role')!.click()
  }

  await remove(held!.role_id)
  await expect.poll(admin.text).toContain('A user still holds this role')
  button('Cancel')!.click()

  await remove(spare)
  await expect.poll(admin.text).toContain('The role is deleted.')
  await expect.poll(() => row(spare)).toBeUndefined()
  const roles = (await host.request('GET', '/users/roles', { cookie: jar.cookie })).body as {
    roles: ReadonlyArray<{ id: string }>
  }
  expect(roles.roles.map((r) => r.id)).not.toContain((created.body as { id: string }).id)
})

test('users change their own password on their account screen', async () => {
  const user = await seedUser(db.url, { permissions: [] })
  const jar = { cookie: await host.signIn(user.email, user.password) }
  const other = await host.signIn(user.email, user.password)
  const admin = mountAdmin('/admin/account', jar)
  const submit = async (current: string, password: string, confirm = password) => {
    await expect.poll(() => button('Change the password')?.disabled).toBe(false)
    type('current', current)
    type('password', password)
    type('confirm', confirm)
    button('Change the password')!.click()
  }

  await submit(user.password, 'a brand new password', 'another password')
  await expect.poll(admin.text).toContain('The passwords do not match.')
  await submit('not the password', 'a brand new password')
  await expect.poll(admin.text).toContain('The current password is wrong.')
  await submit(user.password, 'a brand new password')
  await expect.poll(admin.text).toContain('Your password is changed.')

  expect((await host.request('GET', '/me', { cookie: jar.cookie })).status).toBe(200)
  expect((await host.request('GET', '/me', { cookie: other })).status).toBe(401)
  await host.signIn(user.email, 'a brand new password')
})

test('says why a change is refused', async () => {
  const manager = await seedUser(db.url, { permissions: ['users.manage'] })
  const jar = { cookie: await host.signIn(manager.email, manager.password) }
  const admin = mountAdmin(`/admin/users/${manager.id}`, jar)
  await expect.poll(() => button('Deactivate')).toBeDefined()
  button('Deactivate')!.click()
  await expect.poll(() => button('Deactivate the user')).toBeDefined()
  button('Deactivate the user')!.click()
  await expect.poll(admin.text).toContain('You cannot take away your own access')
})

test('users pick their admin language on their account screen', async () => {
  const user = await seedUser(db.url, { permissions: [] })
  const jar = { cookie: await host.signIn(user.email, user.password) }
  const admin = mountAdmin('/admin/account', jar)
  await expect.poll(() => button('Slovenčina')).toBeDefined()
  button('Slovenčina')!.click()
  await expect.poll(admin.text).toContain('Jazyk administrácie')
  expect((await host.me(jar.cookie)).locale).toBe('sk')
})

test.each([
  ['account screen', [], () => '/admin/account'],
  ['own user screen', ['users.manage'], (id: string) => `/admin/users/${id}`],
])(
  'a language saved on the %s shows even if reading /me again fails',
  async (_, permissions, path) => {
    const user = await seedUser(db.url, { permissions })
    const jar = { cookie: await host.signIn(user.email, user.password) }
    const send = host.browserFetch(jar)
    let reads = 0
    const error = vi.spyOn(console, 'error').mockImplementation(() => {})
    onTestFinished(() => error.mockRestore())
    lifetime.mount(path(user.id), {
      buildId: 'b1',
      fetch: async (input, init) =>
        String(input instanceof Request ? input.url : input).endsWith('/api/me') && ++reads > 1
          ? new Response('down', { status: 503 })
          : send(input, init),
    })
    await expect.poll(() => button('Slovenčina')).toBeDefined()
    button('Slovenčina')!.click()
    await expect.poll(() => document.documentElement.lang).toBe('sk')
    expect(document.body.textContent).toContain('Jazyk administrácie')
  },
)

test.each([
  ['account screen', [], () => '/admin/account'],
  ['own user screen', ['users.manage'], (id: string) => `/admin/users/${id}`],
])(
  'the %s saves and shows the language when the auth provider cannot save it',
  async (_, permissions, path) => {
    const user = await seedUser(db.url, { permissions, locale: 'en' })
    const jar = { cookie: await host.signIn(user.email, user.password) }
    lifetime.mount(path(user.id), {
      modules: adminModules.map((m) =>
        m.auth ? { ...m, auth: { ...m.auth, setLocale: undefined } } : m,
      ),
      buildId: 'b1',
      fetch: host.browserFetch(jar),
    })
    await expect.poll(() => button('Slovenčina')).toBeDefined()
    button('Slovenčina')!.click()
    await expect.poll(() => document.documentElement.lang).toBe('sk')
    expect((await host.me(jar.cookie)).locale).toBe('sk')
  },
)

const checked = (label: string) => {
  const target = [...document.querySelectorAll('label')].find(
    (l) => l.textContent?.trim() === label,
  )?.htmlFor
  return target ? document.getElementById(target)?.getAttribute('aria-checked') : undefined
}
const discardDialog = () =>
  [...document.querySelectorAll<HTMLElement>('[role="dialog"]')].find((d) =>
    d.textContent?.includes('Discard unsaved changes?'),
  )
const pressEscape = () =>
  document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }))
const field = (name: string) => document.querySelector<HTMLInputElement>(`input[name="${name}"]`)

test('unsaved role toggles survive a language change and a refused save', async () => {
  const owner = await seedUser(db.url, { superAdmin: true })
  await host.request('POST', '/users/roles', {
    cookie: await host.signIn(owner.email, owner.password),
    body: { name: 'Log readers', permissions: ['emails.log.view'] },
  })
  const manager = await seedUser(db.url, { permissions: ['users.manage'] })
  const member = await seedUser(db.url, { name: 'Mara Member', permissions: [] })
  const jar = { cookie: await host.signIn(manager.email, manager.password) }
  const admin = mountAdmin(`/admin/users/${member.id}`, jar)
  await expect.poll(() => checked('Log readers')).toBe('false')
  check('Log readers')
  await expect.poll(() => checked('Log readers')).toBe('true')

  button('Slovenčina')!.click()
  await expect.poll(admin.text).toContain('The admin language is saved.')
  expect(checked('Log readers')).toBe('true')
  await expect.poll(bar).toBeTruthy()

  await saveFromBar()
  await expect.poll(admin.text).toContain('You cannot grant a permission you do not hold')
  expect(checked('Log readers')).toBe('true')
  expect(bar()).toBeTruthy()
  const cookie = await host.signIn(member.email, member.password)
  expect((await host.me(cookie)).permissions).toEqual([])
})

test.each([
  { screen: '/admin/roles', open: 'New role', name: 'name', value: 'Half a role' },
  { screen: '/admin/users', open: 'Invite', name: 'email', value: 'half@example.test' },
])(
  'the $open slideover asks before closing with unsaved changes and closes at once without',
  async ({ screen, open, name, value }) => {
    const owner = await seedUser(db.url, { superAdmin: true })
    const admin = mountAdmin(screen, { cookie: await host.signIn(owner.email, owner.password) })
    await expect.poll(() => button(open)?.disabled).toBe(false)

    button(open)!.click()
    await expect.poll(() => field(name)).toBeTruthy()
    button('Cancel')!.click()
    await expect.poll(() => field(name)).toBeNull()
    button(open)!.click()
    await expect.poll(() => field(name)).toBeTruthy()
    pressEscape()
    await expect.poll(() => field(name)).toBeNull()
    expect(discardDialog()).toBeUndefined()

    button(open)!.click()
    await expect.poll(() => field(name)).toBeTruthy()
    type(name, value)
    pressEscape()
    await expect.poll(discardDialog).toBeTruthy()
    button('Keep editing', discardDialog())!.click()
    await expect.poll(discardDialog).toBeUndefined()
    expect(field(name)!.value).toBe(value)

    button('Cancel')!.click()
    await expect.poll(discardDialog).toBeTruthy()
    button('Keep editing', discardDialog())!.click()
    await expect.poll(discardDialog).toBeUndefined()
    const closeButton = () => document.querySelector<HTMLButtonElement>('button[data-slot="close"]')
    closeButton()!.click()
    await expect.poll(discardDialog).toBeTruthy()
    button('Keep editing', discardDialog())!.click()
    await expect.poll(discardDialog).toBeUndefined()
    expect(field(name)!.value).toBe(value)
    expect(closeButton()).toBeTruthy()
    closeButton()!.click()
    await expect.poll(discardDialog).toBeTruthy()
    button('Discard changes', discardDialog())!.click()
    await expect.poll(() => field(name)).toBeNull()
    expect(admin.text()).not.toContain(value)
  },
)

test('a permission unchecked and checked again leaves the role without unsaved changes', async () => {
  const owner = await seedUser(db.url, { superAdmin: true })
  const cookie = await host.signIn(owner.email, owner.password)
  const permissions = ['emails.log.view', 'users.manage']
  await host.request('POST', '/users/roles', { cookie, body: { name: 'Two duties', permissions } })
  const roles = (await host.request('GET', '/users/roles', { cookie })).body as {
    roles: ReadonlyArray<{ name: string; permissions: ReadonlyArray<string> }>
  }
  const stored = roles.roles.find((r) => r.name === 'Two duties')!.permissions
  const labels: Record<string, string> = {
    'emails.log.view': 'View the email log',
    'users.manage': 'Invite and manage users',
  }
  mountAdmin('/admin/roles', { cookie })
  await expect.poll(() => row('Two duties')).toBeDefined()
  row('Two duties')!.click()
  await expect.poll(() => field('name')?.value).toBe('Two duties')

  const first = labels[stored[0]!]!
  check(first)
  await expect.poll(() => checked(first)).toBe('false')
  check(first)
  await expect.poll(() => checked(first)).toBe('true')
  button('Cancel')!.click()
  await expect.poll(() => field('name')).toBeNull()
  expect(discardDialog()).toBeUndefined()
})

test('Cmd/Ctrl+S sends the invitation from inside its slideover', async () => {
  const owner = await seedUser(db.url, { superAdmin: true })
  const admin = mountAdmin('/admin/users', {
    cookie: await host.signIn(owner.email, owner.password),
  })
  await expect.poll(() => button('Invite')?.disabled).toBe(false)
  button('Invite')!.click()
  await expect.poll(() => field('email')).toBeTruthy()
  type('email', 'shortcut@example.test')
  const sent = host.mailer.sent.length
  const shortcut = new KeyboardEvent('keydown', {
    key: 's',
    ctrlKey: true,
    bubbles: true,
    cancelable: true,
  })
  field('email')!.dispatchEvent(shortcut)
  expect(shortcut.defaultPrevented).toBe(true)
  await expect.poll(admin.text).toContain('The invitation to shortcut@example.test is on its way.')
  expect(field('email')).toBeNull()
  await expect.poll(() => host.mailer.sent.length).toBe(sent + 1)
})

const prompt = () =>
  [...document.querySelectorAll<HTMLElement>('[role="dialog"]')].find((dialog) =>
    dialog.textContent?.includes('Confirm your password'),
  )
const stamps = (by: string) =>
  sqlQuery(db.url, 'select body from demo.note where body = $1', [`Stamped by ${by}`])
async function openNotes(name: string) {
  const user = await seedUser(db.url, { name, permissions: ['demo.notes.view'] })
  const jar = { cookie: await host.signIn(user.email, user.password) }
  const admin = mountAdmin('/admin/demo/notes', jar)
  await expect.poll(admin.text).toContain('hello from demo')
  return { user, admin }
}
async function answerPrompt(password: string) {
  await expect.poll(prompt).toBeDefined()
  type('password', password)
  button('Confirm', prompt())!.click()
}

test('a sensitive action asks for the password, runs once it is right, and does not ask again', async () => {
  const { user, admin } = await openNotes('Petra')
  button('Add a stamped note')!.click()
  await answerPrompt('not the password')
  await expect.poll(admin.text).toContain('The password is wrong.')
  expect(await stamps('Petra')).toEqual([])

  await answerPrompt(user.password)
  await expect.poll(admin.text).toContain('Stamped by Petra')
  await expect.poll(prompt).toBeUndefined()
  expect(admin.text()).not.toContain('The note could not be stamped.')

  button('Add a stamped note')!.click()
  await expect.poll(() => stamps('Petra')).toHaveLength(2)
  expect(prompt()).toBeUndefined()
})

test('two sensitive actions waiting at once share one password prompt', async () => {
  const { user } = await openNotes('Dana')
  button('Add a stamped note')!.click()
  button('Add a stamped note')!.click()
  await lifetime.settled()
  expect(document.querySelectorAll('input[name="password"]')).toHaveLength(1)
  await answerPrompt(user.password)
  await expect.poll(() => stamps('Dana')).toHaveLength(2)
  await expect.poll(prompt).toBeUndefined()
})

test('cancelling the password prompt runs nothing and the screen gets the refusal', async () => {
  const { admin } = await openNotes('Cyril')
  button('Add a stamped note')!.click()
  await expect.poll(prompt).toBeDefined()
  button('Cancel', prompt())!.click()
  await expect.poll(admin.text).toContain('The note could not be stamped.')
  await expect.poll(prompt).toBeUndefined()
  expect(await stamps('Cyril')).toEqual([])
})

test('leaving the screen closes the password prompt and the action never runs', async () => {
  const { user, admin } = await openNotes('Lea')
  button('Add a stamped note')!.click()
  await expect.poll(prompt).toBeDefined()
  await admin.text.app.config.globalProperties.$router.push('/')
  await expect.poll(prompt).toBeUndefined()
  const confirmed = await host.request('POST', '/users/password-confirmation', {
    cookie: admin.jar.cookie,
    body: { password: user.password },
  })
  expect(confirmed.status).toBe(204)
  await lifetime.settled()
  expect(await stamps('Lea')).toEqual([])
})

const withNoteRoute = adminModules.map((m) =>
  m.id === 'demo'
    ? {
        ...demoAdmin,
        routes: [
          ...demoAdmin.routes,
          { ...demoAdmin.routes[0]!, name: 'demo.note' as const, path: '/demo/notes/:id' as const },
        ],
      }
    : m,
)
/** The Notes screen whose stamp requests number `held` get their first answer only at `release`. */
async function openNotesHolding(name: string, path: string, held: ReadonlyArray<number>) {
  const user = await seedUser(db.url, { name, permissions: ['demo.notes.view'] })
  const jar = { cookie: await host.signIn(user.email, user.password) }
  const send = host.browserFetch(jar)
  const gate = lifetime.gate()
  let stampRequests = 0
  unmountPrevious()
  const text = lifetime.mount(path, {
    buildId: 'b1',
    modules: withNoteRoute,
    fetch: async (input, init) => {
      const holds =
        new Request(input, init).url.endsWith('/api/demo/stamps') && held.includes(++stampRequests)
      const response = await send(input, init)
      if (holds) await gate.park()
      return response
    },
  })
  unmountPrevious = text.unmount
  await expect.poll(text).toContain('hello from demo')
  const router = text.app.config.globalProperties.$router
  return { user, text, router, release: gate.resolve, requests: () => stampRequests }
}

test('a query-only navigation closes the password prompt and the action never runs', async () => {
  const { text, router } = await openNotesHolding('Viera', '/admin/demo/notes', [])
  button('Add a stamped note')!.click()
  await expect.poll(prompt).toBeDefined()
  await router.push('/demo/notes?page=2')
  await expect.poll(prompt).toBeUndefined()
  await expect.poll(text).toContain('The note could not be stamped.')
  await lifetime.settled()
  expect(await stamps('Viera')).toEqual([])
})

test('a refusal that arrives after a move to another record of the same route asks nothing', async () => {
  const { text, router, release, requests } = await openNotesHolding(
    'Zora',
    '/admin/demo/notes/1',
    [1],
  )
  button('Add a stamped note')!.click()
  await expect.poll(requests).toBe(1)
  await lifetime.settled()
  await router.push('/demo/notes/2')
  release()
  await expect.poll(text).toContain('The note could not be stamped.')
  await lifetime.settled()
  expect(prompt()).toBeUndefined()
  expect(requests()).toBe(1)
})

test('a refusal that arrives after the password was confirmed is repeated without a second prompt', async () => {
  const { user, release, requests } = await openNotesHolding('Hana', '/admin/demo/notes', [2])
  button('Add a stamped note')!.click()
  button('Add a stamped note')!.click()
  await answerPrompt(user.password)
  await expect.poll(() => stamps('Hana')).toHaveLength(1)
  await expect.poll(prompt).toBeUndefined()
  release()
  await expect.poll(() => stamps('Hana')).toHaveLength(2)
  await lifetime.settled()
  expect(prompt()).toBeUndefined()
  expect(requests()).toBe(4)
})

test('a refusal that arrives after the prompt was cancelled is refused without a second prompt', async () => {
  const { text, release, requests } = await openNotesHolding('Olga', '/admin/demo/notes', [2])
  button('Add a stamped note')!.click()
  button('Add a stamped note')!.click()
  await expect.poll(prompt).toBeDefined()
  button('Cancel', prompt())!.click()
  await expect.poll(text).toContain('The note could not be stamped.')
  await expect.poll(prompt).toBeUndefined()
  release()
  await lifetime.settled()
  expect(prompt()).toBeUndefined()
  expect(requests()).toBe(2)
  expect(await stamps('Olga')).toEqual([])
})

/**
 * The Notes screen for a password prompt whose confirmation is answered only once a navigation
 * `leave` started is pending (held before it resolves, as while a lazy screen loads).
 */
async function openNotesLeavingWhileConfirming(name: string, leave: (router: Router) => unknown) {
  const user = await seedUser(db.url, { name, permissions: ['demo.notes.view'] })
  const jar = { cookie: await host.signIn(user.email, user.password) }
  const send = host.browserFetch(jar)
  const loading = lifetime.gate()
  const pending = Promise.withResolvers<void>()
  let stampRequests = 0
  unmountPrevious()
  const text = lifetime.mount('/admin/', {
    buildId: 'b1',
    fetch: async (input, init) => {
      const { url } = new Request(input, init)
      if (url.endsWith('/api/demo/stamps')) stampRequests++
      const response = await send(input, init)
      if (url.endsWith('/api/users/password-confirmation') && response.ok) {
        leave(router)
        await pending.promise
      }
      return response
    },
  })
  unmountPrevious = text.unmount
  const router: Router = text.app.config.globalProperties.$router
  await router.push('/demo/notes')
  await expect.poll(text).toContain('hello from demo')
  router.beforeResolve(async () => {
    pending.resolve()
    await loading.park()
  })
  button('Add a stamped note')!.click()
  await answerPrompt(user.password)
  await pending.promise
  await lifetime.settled()
  return { text, arrive: loading.resolve, requests: () => stampRequests }
}

test('a query navigation under way when the password is accepted stops the repeat', async () => {
  const { text, arrive, requests } = await openNotesLeavingWhileConfirming('Ema', (router) =>
    router.push('/demo/notes?page=2'),
  )
  await expect.poll(text).toContain('The note could not be stamped.')
  arrive()
  await lifetime.settled()
  expect(requests()).toBe(1)
  expect(await stamps('Ema')).toEqual([])
  expect(prompt()).toBeUndefined()
})

test('leaving for a screen that is still loading while the password is checked stops the repeat', async () => {
  const { arrive, requests } = await openNotesLeavingWhileConfirming('Ida', (router) =>
    router.push('/'),
  )
  expect(requests()).toBe(1)
  arrive()
  await expect.poll(() => location.pathname).toBe('/admin/')
  await lifetime.settled()
  expect(requests()).toBe(1)
  expect(await stamps('Ida')).toEqual([])
  expect(prompt()).toBeUndefined()
})
