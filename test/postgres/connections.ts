import net from 'node:net'
import { afterAll, beforeAll } from 'vitest'

/**
 * A TCP proxy in front of the Postgres of `url()` that counts the connections opened through it.
 * Read `url` and `opened` inside tests.
 */
export function useCountedConnections(url: () => string): {
  readonly url: string
  readonly opened: number
} {
  let opened = 0
  const sockets = new Set<net.Socket>()
  const server = net.createServer((client) => {
    opened++
    const target = new URL(url())
    const upstream = net.connect(Number(target.port), target.hostname)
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
  }
}
