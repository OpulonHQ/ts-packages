import { Schema } from 'effect'

/** What `<apiPrefix>/me` returns to a signed-in staff user. */
export const Me = Schema.Struct({
  /** The server's build id; the admin compares it with its own to ask for a reload. */
  buildId: Schema.String,
  user: Schema.Struct({ id: Schema.String, name: Schema.String, email: Schema.String }),
  /** The user's admin locale; null means the admin default. */
  locale: Schema.NullOr(Schema.String),
  /** Permission keys the user holds. */
  permissions: Schema.Array(Schema.String),
  /** Ids of the composed (enabled) modules. */
  modules: Schema.Array(Schema.String),
  /** Every permission key the composed modules declare; labels live in admin messages. */
  permissionCatalog: Schema.Array(Schema.String),
  /** The host's content locales, first = default (`composeServer({ contentLocales })`). */
  contentLocales: Schema.Array(Schema.String),
})
export type Me = typeof Me.Type
