import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  onTestFinished,
  test,
  vi,
} from 'vitest'
import { useAdminLifetime } from './admin-lifetime.ts'

const admin = useAdminLifetime()
const later = () => new Promise((resolve) => setTimeout(resolve, 50))
let served = 0
let cleaned = 0
const host = admin.track({
  cleanup: async () => {
    await later()
    cleaned++
  },
})

test('a test can end while its admin waits on a held request', () => {
  const gate = admin.gate()
  admin.mount('/admin/', {
    fetch: async () => {
      await gate.promise
      await later()
      served++
      return new Response('', { status: 401 })
    },
  })
  onTestFinished(() => void host.cleanup())
  expect(document.querySelector('#app')).toBeTruthy()
})

test('the next test starts after that admin unmounted and its requests and cleanup settled', () => {
  expect(served).toBeGreaterThan(0)
  expect(cleaned).toBe(1)
  expect(document.body.innerHTML).toBe('')
})

let chained = 0
const chain = admin.track({
  first: () => later(),
  second: async () => {
    chained++
  },
})
test('a call chained after a timer still belongs to the test that started it', () => {
  void chain.first().then(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0))
    await chain.second()
  })
})

test('the next test starts after the chained call settled', () => {
  expect(chained).toBe(1)
})

const failing = admin.track({
  fail: async () => {
    throw new Error('detached failure')
  },
})
test.fails('a tracked call that rejects unawaited fails its test', () => {
  void failing.fail()
})

const rejecting = admin.track({
  fail: async () => {
    throw new Error('expected failure')
  },
})
test('a tracked call the test expects to reject does not fail it', async () => {
  await expect(rejecting.fail()).rejects.toThrow('expected failure')
  await expect(rejecting.fail().then(() => {})).rejects.toThrow('expected failure')
  const caught = await rejecting.fail().catch((error: unknown) => error)
  expect(caught).toBeInstanceOf(Error)
})

const derived = admin.track({
  value: async () => 'actual',
  fail: async () => {
    throw new Error('chained failure')
  },
})
test.fails('an assertion that fails in work chained on a tracked call fails its test', () => {
  void derived.value().then((value) => {
    expect(value).toBe('expected')
  })
})

test.fails('a tracked rejection passed on through a chained call fails its test', () => {
  void derived.fail().then(() => {})
})

let startedOnFailure = 0
const onFailure = admin.track({
  run: async () => {
    await later()
    startedOnFailure++
  },
})
test.fails('a failing test that chains tracked calls from onTestFailed', ({ onTestFailed }) => {
  onTestFailed(
    () =>
      void onFailure.run().then(async () => {
        await later()
        await onFailure.run()
      }),
  )
  expect('failed').toBe('passed')
})

test('the next test starts after the calls from onTestFailed settled', () => {
  expect(startedOnFailure).toBe(2)
})

describe('a call tracked before its test', () => {
  const early = admin.track({ value: async () => 1 })
  let call: Promise<number>
  beforeAll(() => {
    call = early.value()
  })
  test.fails('fails the test whose chained work fails', () => {
    void call.then((value) => {
      expect(value).toBe(2)
    })
  })
})

describe('after a call between tests rejected', () => {
  let settled = 0
  const host = admin.track({
    fail: async () => {
      throw new Error('between-test failure')
    },
    slow: async () => {
      await later()
      settled++
    },
  })
  afterEach(() => void host.slow())
  test.fails('a failing test whose onTestFailed call rejects', ({ onTestFailed }) => {
    onTestFailed(() => void host.fail())
    expect('failed').toBe('passed')
  })
  test.fails('the next test fails on that rejection', () => {})
  test('the test after it starts once the afterEach calls settled', () => {
    expect(settled).toBe(2)
  })
})

let ranAfterTimeout = false
test('settled waits for the calls a test started', async () => {
  let finished = false
  void admin
    .track({
      run: async () => {
        await later()
        finished = true
      },
    })
    .run()
  await admin.settled()
  expect(finished).toBe(true)
})

test('settled returns as soon as the only call left parks at a gate', async () => {
  const gate = admin.gate()
  let parked = false
  const call = admin
    .track({
      run: async () => {
        await later()
        parked = true
        await gate.park()
      },
    })
    .run()
  const started = Date.now()
  await admin.settled()
  expect(parked).toBe(true)
  expect(Date.now() - started).toBeLessThan(1000)
  gate.resolve()
  await call
})

const slowly = () => {
  let attempts = 0
  return vi.waitFor(() => expect(++attempts).toBe(3))
}

test('settled waits for other work while one call is parked at two gates', async () => {
  const first = admin.gate()
  const second = admin.gate()
  let finished = false
  const host = admin.track({
    parkTwice: () => Promise.all([first.park(), second.park()]),
    other: async () => {
      await slowly()
      finished = true
    },
  })
  void host.parkTwice()
  void host.other()
  await admin.settled()
  expect(finished).toBe(true)
})

test('every concurrent settled returns as soon as the last call parks', async () => {
  const gate = admin.gate()
  const host = admin.track({
    run: async () => {
      await slowly()
      await gate.park()
    },
  })
  void host.run()
  const started = Date.now()
  await Promise.all([admin.settled(), admin.settled()])
  expect(Date.now() - started).toBeLessThan(1000)
})

test('settled does not wait for work chained on a parked call', async () => {
  const gate = admin.gate()
  let continued = false
  void admin
    .track({ run: async () => {} })
    .run()
    .then(() => gate.park())
    .then(() => {
      continued = true
    })
  await admin.settled()
  expect(continued).toBe(false)
  gate.resolve()
  await admin.settled()
  expect(continued).toBe(true)
})

test('settled waits for calls that short timers keep starting', async () => {
  let attempts = 0
  const host = admin.track({
    retry: async () => {
      if (++attempts < 16) setTimeout(() => void host.retry(), 0)
    },
  })
  void host.retry()
  await admin.settled()
  expect(attempts).toBe(16)
})

describe('calls that short timers keep starting', () => {
  const admin = useAdminLifetime()
  let attempts = 0
  const host = admin.track({
    retry: async () => {
      if (++attempts === 16) throw new Error('last retry failed')
      setTimeout(() => void host.retry(), 0)
    },
  })
  test.fails('fail their test when the last one rejects', () => {
    onTestFinished(() => void host.retry())
  })
  test('are over before the next test starts', () => {
    expect(attempts).toBe(16)
  })
})

describe('a gate made by work that is still finishing', () => {
  const admin = useAdminLifetime()
  let passed = false
  test('starts while its test ends', () => {
    const held = admin.gate()
    const host = admin.track({
      run: async () => {
        await held.promise
        await admin.gate().promise
        passed = true
      },
    })
    void host.run()
  })
  test('is opened by cleanup', () => {
    expect(passed).toBe(true)
  })
})

describe('a test that leaves fake timers on', () => {
  beforeEach(({ onTestFinished }) => onTestFinished(() => void vi.useRealTimers()))
  useAdminLifetime()
  test('is cleaned up', () => {
    vi.useFakeTimers()
  })
  test('does not stop the next test', () => {})
})

describe('calls started after the last test', () => {
  let finished = false
  describe('of a suite', () => {
    const admin = useAdminLifetime()
    const host = admin.track({
      run: async () => {
        await slowly()
        finished = true
      },
    })
    afterAll(() => void host.run())
    test('is over', () => {})
  })
  test('are waited for', () => {
    expect(finished).toBe(true)
  })
})

test.fails('a test that times out', { timeout: 50 }, () => new Promise(() => {}))
test.fails('a later test is not run while the timed-out body may still run', () => {
  ranAfterTimeout = true
})
afterAll(() => expect(ranAfterTimeout).toBe(false))
