import * as Base64Url from 'effect/encoding/Base64Url'
import * as Hex from 'effect/encoding/Hex'
import { Effect } from 'effect'

/** Days a share link works. */
export const shareLinkDays = 7

export const newShareToken = () => Base64Url.encode(crypto.getRandomValues(new Uint8Array(32)))

/** SHA-256 hex of a share link's token: only the hash is stored. */
export const hashShareToken = (token: string) =>
  Effect.promise(async () =>
    Hex.encode(
      new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(token))),
    ),
  )
