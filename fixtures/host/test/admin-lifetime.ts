import { AsyncLocalStorage } from 'node:async_hooks'
import { type AdminOptions, createAdmin } from '@opulonjs/admin'
import { afterAll, beforeEach } from 'vitest'
import { brand } from '../admin/brand.ts'
import { adminModules } from '../admin/modules.ts'

const { setTimeout, Date } = globalThis

type Call = { readonly chainedOn?: Promise<unknown>; parks: number }
type Calls = {
  readonly busy: Map<Promise<unknown>, Call>
  started: number
  readonly rejected: Array<{ readonly call: Watched<unknown>; readonly error: unknown }>
}

const running = new AsyncLocalStorage<Call>()

const follow = (calls: Calls, promise: Promise<unknown>, call: Call = { parks: 0 }) => {
  calls.started++
  calls.busy.set(promise, call)
  const done = () => void calls.busy.delete(promise)
  Promise.prototype.then.call(promise, done, done)
}

const staysIdle = async (calls: Calls, idle: () => boolean, deadline: number) => {
  for (let ticks = 0, seen = calls.started; ticks < 2; seen = calls.started) {
    await new Promise((resolve) => setTimeout(resolve, 0))
    if (idle() && calls.started === seen) ticks++
    else if (Date.now() > deadline) return false
    else ticks = 0
  }
  return true
}

// `await` adopts a plain Promise without calling `then`, so only a subclass sees every consumer.
class Watched<T> extends Promise<T> {
  observed = false
  current: (() => Calls) | undefined
  watch(current: () => Calls, call: Call) {
    this.current = current
    const calls = current()
    follow(calls, this, call)
    Promise.prototype.then.call(this, undefined, (error: unknown) =>
      calls.rejected.push({ call: this, error }),
    )
    return this
  }
  override then<A = T, B = never>(
    onFulfilled?: ((value: T) => A | PromiseLike<A>) | null,
    onRejected?: ((reason: unknown) => B | PromiseLike<B>) | null,
  ): Promise<A | B> {
    this.observed = true
    const call: Call = { chainedOn: this, parks: 0 }
    const within = <V, R>(react?: ((value: V) => R) | null) =>
      react && ((value: V) => running.run(call, react, value))
    const next = super.then(within(onFulfilled), within(onRejected))
    if (this.current && next instanceof Watched) next.watch(this.current, call)
    return next
  }
}

/**
 * Admin journeys for one test file. When a test finishes, after its own cleanup callbacks, the
 * mounted admins unmount, the test's gates open and every call the admins or a `track`ed host
 * started settles, including work chained on a tracked call (failing after 5s). A tracked
 * call that rejected while nothing awaited or caught it fails the test that started it. Calls
 * started between tests (`beforeAll`, `onTestFailed`) settle before the next test starts, and
 * calls started after the last test before the suite ends.
 * Vitest does not cancel a timed-out test body or hook, so once a test or its hooks time out,
 * its calls do not settle or an admin fails to unmount, no later test in the file runs: a late
 * body cannot reach another test's DOM, URL or data.
 */
export const useAdminLifetime = () => {
  type Lifetime = Calls & {
    readonly name: string
    readonly unmounts: Array<() => void>
    unmountFailed: boolean
    readonly gates: Array<() => void>
    gatesOpen: boolean
  }
  const fresh = (name: string): Lifetime => ({
    name,
    unmounts: [],
    unmountFailed: false,
    gates: [],
    gatesOpen: false,
    busy: new Map(),
    started: 0,
    rejected: [],
  })
  let current = fresh('before the first test')
  let unfinished: string | undefined
  let previous: { readonly signal: AbortSignal; readonly name: string } | undefined
  const tracked =
    (fn: Parameters<typeof Reflect.apply>[0], self: unknown) =>
    (...args: unknown[]): unknown => {
      const call: Call = { parks: 0 }
      const result: unknown = running.run(call, () => Reflect.apply(fn, self, args))
      if (result instanceof Promise)
        return new Watched((resolve, reject) => {
          result.then(resolve, reject)
        }).watch(() => current, call)
      return typeof result === 'function' ? tracked(result, undefined) : result
    }

  const close = async (lifetime: Lifetime) => {
    const failures: Array<unknown> = []
    let clean = false
    try {
      const deadline = Date.now() + 5000
      let unmounted = 0
      let settled: boolean
      do {
        for (; unmounted < lifetime.unmounts.length; unmounted++) {
          try {
            lifetime.unmounts[unmounted]?.()
          } catch (error) {
            failures.push(...(error instanceof AggregateError ? error.errors : [error]))
          }
        }
        lifetime.gatesOpen = true
        for (const release of lifetime.gates) release()
        settled = await staysIdle(lifetime, () => lifetime.busy.size === 0, deadline)
      } while (settled && unmounted < lifetime.unmounts.length && Date.now() <= deadline)
      document.body.replaceChildren()
      if (!settled)
        failures.push(new Error(`admin or host calls from ${lifetime.name} still pending after 5s`))
      else if (Date.now() > deadline)
        failures.push(new Error(`cleanup of ${lifetime.name} took more than 5s`))
      for (const { call, error } of lifetime.rejected) if (!call.observed) failures.push(error)
      clean = settled && unmounted === lifetime.unmounts.length && !lifetime.unmountFailed
    } finally {
      if (!clean) unfinished ??= lifetime.name
    }
    if (failures.length === 1) throw failures[0]
    if (failures.length > 1)
      throw new AggregateError(failures, `cleanup of ${lifetime.name} failed`)
  }

  beforeEach(async ({ signal, task, onTestFinished }) => {
    if (previous?.signal.aborted) unfinished ??= previous.name
    previous = { signal, name: `"${task.name}"` }
    const between = current
    const lifetime = fresh(`"${task.name}"`)
    onTestFinished(async () => {
      try {
        await close(lifetime)
      } finally {
        current = fresh(`after "${task.name}"`)
      }
    })
    if (unfinished)
      throw new Error(`Not run: ${unfinished} timed out or left calls pending and may still run`)
    try {
      await close(between)
    } finally {
      current = lifetime
    }
  })

  afterAll(() => close(current))

  return {
    track: <Host extends object>(host: Host): Host =>
      new Proxy(host, {
        get: (target, key, receiver) => {
          const value: unknown = Reflect.get(target, key, receiver)
          return typeof value === 'function' ? tracked(value, target) : value
        },
      }),
    /** Waits until every call the test started has settled or is parked at a gate. */
    settled: async () => {
      const calls = current
      const { busy, name } = calls
      const waits = ({ chainedOn, parks }: Call) =>
        parks > 0 || (chainedOn !== undefined && busy.has(chainedOn))
      if (!(await staysIdle(calls, () => [...busy.values()].every(waits), Date.now() + 5000)))
        throw new Error(`admin or host calls from ${name} still pending after 5s`)
    },
    gate: () => {
      const gate = Promise.withResolvers<void>()
      current.gates.push(gate.resolve)
      if (current.gatesOpen) gate.resolve()
      const park = async () => {
        const call = running.getStore()
        if (call) call.parks++
        try {
          await gate.promise
        } finally {
          if (call) call.parks--
        }
      }
      return { ...gate, park }
    },
    mount: (
      path: string,
      {
        fetch,
        modules = adminModules,
        ...options
      }: Partial<AdminOptions> & { readonly fetch: typeof globalThis.fetch },
    ) => {
      const lifetime = current
      const pending =
        <T>(load: () => Promise<T>) =>
        () => {
          const loading = load()
          follow(lifetime, loading)
          return loading
        }
      const readBody = (answer: Response) => {
        for (const read of ['json', 'text', 'arrayBuffer', 'blob'] as const) {
          const original = answer[read].bind(answer)
          Object.defineProperty(answer, read, {
            value: () => {
              const reading = original()
              follow(lifetime, reading)
              return reading
            },
          })
        }
      }
      history.replaceState(null, '', path)
      document.body.innerHTML = '<div id="app"></div>'
      const app = createAdmin({
        brand,
        buildId: 'build-1',
        ...options,
        modules: modules.map((m) => ({
          ...m,
          messages: {
            ...Object.fromEntries(
              Object.entries(m.messages).map(([locale, load]) => [locale, load && pending(load)]),
            ),
            en: pending(m.messages.en),
          },
        })),
        fetch: (input, init) => {
          const call: Call = { parks: 0 }
          const response = running.run(call, () => fetch(input, init))
          if (!(response instanceof Watched)) follow(lifetime, response, call)
          Promise.prototype.then.call(response, readBody, () => {})
          return response
        },
      })
      app.mount('#app')
      let mounted = true
      const unmount = () => {
        if (!mounted) return
        mounted = false
        const errors: Array<unknown> = []
        const { errorHandler } = app.config
        app.config.errorHandler = (error) => void errors.push(error)
        try {
          app.unmount()
        } catch (error) {
          errors.push(error)
        } finally {
          app.config.errorHandler = errorHandler
        }
        if (errors.length > 0) {
          lifetime.unmountFailed = true
          throw errors.length === 1 ? errors[0] : new AggregateError(errors, 'unmount failed')
        }
      }
      lifetime.unmounts.push(unmount)
      return Object.assign(() => document.body.textContent ?? '', { app, unmount })
    },
  }
}
