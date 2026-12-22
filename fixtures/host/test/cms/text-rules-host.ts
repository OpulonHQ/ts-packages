import { defineCms, fields } from '@opulonjs/cms/api'
import { cms } from '@opulonjs/cms/server'
import { composeServer, core } from '@opulonjs/core'
import { emails } from '@opulonjs/emails/server'
import { media } from '@opulonjs/media/server'
import { users } from '@opulonjs/users/server'
import { contentLocales } from '../../cms/definitions.ts'

const code = {
  regex: /[A-Z]{2}|[A-Z]{2}\d+/g,
  message: { en: 'Use two capital letters, then digits.', sk: 'Dve veľké písmená, potom číslice.' },
}
const coded = (localized: boolean) =>
  fields.text({ label: { en: 'Code', sk: 'Kód' }, localized, pattern: code })

export const definitions = defineCms({
  sections: {
    rooms: {
      label: { en: 'Rooms', sk: 'Miestnosti' },
      fields: {
        code: coded(true),
        rooms: fields.list({
          label: { en: 'Room list', sk: 'Zoznam miestností' },
          item: { code: coded(false) },
        }),
      },
    },
  },
  systemPages: {},
  collections: {
    topics: {
      label: { en: 'Topics', sk: 'Témy' },
      fields: {
        name: fields.text({ label: 'Name', localized: false }),
        key: fields.text({
          label: { en: 'URL key', sk: 'Kľúč v URL' },
          localized: false,
          pattern: {
            regex: /[a-z0-9]+(?:-[a-z0-9]+)*/,
            message: {
              en: 'Use lowercase letters, digits and dashes.',
              sk: 'Použite malé písmená, číslice a pomlčky.',
            },
          },
          unique: true,
        }),
        slogan: fields.text({ label: { en: 'Slogan', sk: 'Slogan' }, unique: true }),
        importKey: fields.text({
          label: 'Import key',
          localized: false,
          private: true,
          unique: true,
        }),
      },
    },
    services: {
      label: 'Services',
      fields: { key: fields.text({ label: 'Key', localized: false, unique: true }) },
    },
  },
  settings: { code: coded(false) },
})

export const rulesServer = composeServer({
  modules: [
    core(),
    emails({ from: 'Test <noreply@example.test>', brand: { name: 'Test' } }),
    users(),
    media({ widths: [320] }),
    cms({ definitions }),
  ],
  contentLocales,
})
