import { defineAdminModule } from '@opulonjs/admin'
import { defineComponent, h, nextTick, onBeforeUnmount, ref, watchEffect } from 'vue'
import {
  afterAll,
  beforeEach,
  describe,
  expect,
  onTestFinished,
  test,
  type TestError,
} from 'vitest'
import { useAdminLifetime } from './admin-lifetime.ts'

const signal = ref(0)
let reactions = 0
const failsToUnmount = defineAdminModule({
  id: 'stuck',
  routes: [
    {
      name: 'stuck.page',
      path: '/stuck',
      public: true,
      component: async () => ({
        default: defineComponent(() => {
          watchEffect(() => {
            if (signal.value >= 0) reactions++
          })
          onBeforeUnmount(() => {
            throw new Error('unmount failed')
          })
          return () => h('p', 'stuck screen')
        }),
      }),
    },
  ],
  auth: { signInRoute: 'stuck.page' },
  messages: { en: async () => ({ default: {} }), sk: async () => ({ default: {} }) },
})

describe.each([
  ['after its test', false],
  ['by its test', true],
])('an admin that throws while unmounted %s', (_, byTest) => {
  const admin = useAdminLifetime()
  let ranAfterUnmount = false

  test.fails('fails that test', async () => {
    const text = admin.mount('/admin/stuck', {
      fetch: async () => new Response('', { status: 401 }),
      modules: [failsToUnmount],
    })
    await expect.poll(text).toContain('stuck screen')
    if (byTest) text.unmount()
  })

  test.fails('keeps later tests from running while it may still be mounted', () => {
    ranAfterUnmount = true
  })

  afterAll(async () => {
    expect(ranAfterUnmount).toBe(false)
    const before = reactions
    signal.value++
    await nextTick()
    expect(reactions, 'the admin still reacts after its unmount threw').toBe(before)
  })
})

const closing = (...hooks: ReadonlyArray<() => void>) =>
  defineAdminModule({
    ...failsToUnmount,
    routes: [
      {
        name: 'stuck.page',
        path: '/stuck',
        public: true,
        component: async () => ({
          default: defineComponent(() => {
            for (const hook of hooks) onBeforeUnmount(hook)
            return () => h('p', 'closing screen')
          }),
        }),
      },
    ],
  })
const fail = (message: string) => () => {
  throw new Error(message)
}

describe('the report of a failed cleanup', () => {
  let errors: ReadonlyArray<TestError> = []
  beforeEach(({ task, onTestFinished }) =>
    onTestFinished(() => {
      errors = [...(task.result?.errors ?? [])]
    }),
  )

  describe('with several causes', () => {
    const admin = useAdminLifetime()
    const host = admin.track({
      reject: async () => fail('rejected call')(),
      stuck: () => new Promise<never>(() => {}),
    })
    test.fails('fails its test', async () => {
      const text = admin.mount('/admin/stuck', {
        fetch: async () => new Response('', { status: 401 }),
        modules: [closing(fail('first hook'), fail('second hook'))],
      })
      await expect.poll(text).toContain('closing screen')
      void host.reject()
      void host.stuck()
    })
  })
  test('shows each of them with its stack', () => {
    expect(errors.map(({ message }) => message)).toEqual([
      'first hook',
      'second hook',
      'admin or host calls from "fails its test" still pending after 5s',
      'rejected call',
    ])
    for (const index of [0, 1, 3])
      expect(errors[index]?.stack).toContain('admin-lifetime-unmount.test.ts')
  })

  describe('with timers that start calls forever', () => {
    const admin = useAdminLifetime()
    let stopped = false
    const host = admin.track({
      again: async () => {
        if (!stopped) setTimeout(() => void host.again(), 0)
      },
    })
    afterAll(() => {
      stopped = true
    })
    test.fails('fails its test', () => {
      onTestFinished(() => void host.again())
    })
  })
  test('names the pending calls after 5s', () => {
    expect(errors.map(({ message }) => message)).toEqual([
      'admin or host calls from "fails its test" still pending after 5s',
    ])
  })

  describe('that took too long', () => {
    const admin = useAdminLifetime()
    test.fails('fails its test', async () => {
      const text = admin.mount('/admin/stuck', {
        fetch: async () => new Response('', { status: 401 }),
        modules: [
          closing(() => void Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, 5100)),
        ],
      })
      await expect.poll(text).toContain('closing screen')
    })
    test('says so and lets the next test run', () => {
      expect(errors.map(({ message }) => message)).toEqual([
        'cleanup of "fails its test" took more than 5s',
      ])
    })
  })
})
