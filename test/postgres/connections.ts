import net from 'node:net'
import { afterAll, beforeAll } from 'vitest'

const readyForQuery = 'Z'.charCodeAt(0)
const idle = 'I'.charCodeAt(0)

/**
 * A TCP proxy in front of the Postgres of `url()` that counts the connections opened through it
 * and the transactions they ran. Read `url`, `opened` and `transactions` inside tests.
 */
export function useCountedConnections(url: () => string): {
  readonly url: string
  readonly opened: number
  readonly transactions: number
} {
  let opened = 0
  let transactions = 0
  const countTransactions = () => {
    let received: Buffer = Buffer.alloc(0)
    let connected = false
    return (chunk: Buffer) => {
      received = Buffer.concat([received, chunk])
      while (received.length >= 5) {
        const end = 1 + received.readInt32BE(1)
        if (received.length < end) return
        const outsideTransaction = received[0] === readyForQuery && received[5] === idle
        if (outsideTransaction && connected) transactions++
        connected ||= outsideTransaction
        received = received.subarray(end)
      }
    }
  }
  const sockets = new Set<net.Socket>()
  const server = net.createServer((client) => {
    opened++
    const target = new URL(url())
    const upstream = net.connect(Number(target.port), target.hostname)
    upstream.on('data', countTransactions())
    for (const [socket, peer] of [
      [client, upstream],
      [upstream, client],
    ] as const) {
      sockets.add(socket)
      socket.on('error', () => peer.destroy())
      socket.on('close', () => sockets.delete(socket))
      socket.pipe(peer)
    }
  })
  beforeAll(() => new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve)))
  afterAll(async () => {
    for (const socket of sockets) socket.destroy()
    await new Promise((resolve) => server.close(resolve))
  })
  return {
    get url() {
      const proxied = new URL(url())
      proxied.hostname = '127.0.0.1'
      proxied.port = String((server.address() as net.AddressInfo).port)
      return proxied.href
    },
    get opened() {
      return opened
    },
    get transactions() {
      return transactions
    },
  }
}
