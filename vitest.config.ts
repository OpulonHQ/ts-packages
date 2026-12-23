import vue from '@vitejs/plugin-vue'
import { realpathSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { defineConfig } from 'vitest/config'
import { opulonUi } from './packages/ui/src/vite.ts'

process.env.TMPDIR = realpathSync(tmpdir())

// In-repo, packages resolve each other to src through the @opulonjs/source export condition.
const source = '@opulonjs/source'
const resolve = { conditions: [source, 'module', 'browser', 'development|production'] }
const ssr = { resolve: { conditions: [source, 'module', 'node', 'development|production'] } }
const globalSetup = ['test/postgres/global-setup.ts']
// Better Auth imports this package, whose "module" build (picked by the conditions above) uses
// directory imports Node cannot load; let Vite transform it instead.
const server = { deps: { inline: [/better-auth/, /@opentelemetry\/semantic-conventions/] } }
// Browser-side tests (the admin shell mounted in happy-dom, anything importing ui/admin) get
// Nuxt UI and the offline icons as `opulonAdmin()` adds them. The preset is assembled from
// source here because a bare package import in this config would load the package's dist.
const adminTests = [
  'fixtures/host/test/{shell,admin-languages,admin-catalogs,packages,email-log,email-templates,users-admin,audit-admin,admin-lifetime,admin-lifetime-drain,admin-lifetime-unmount,admin-lifetime-late-mount}.test.ts',
  'packages/{ui,admin}/test/**/*.test.ts',
  'packages/cms/test/link-target.test.ts',
  'fixtures/host/test/media/admin.test.ts',
  'fixtures/host/test/admin-late-results.test.ts',
  'fixtures/host/test/turnstile-admin.test.ts',
  'fixtures/host/test/turnstile-unavailable-admin.test.ts',
  'fixtures/host/test/cms/admin.test.ts',
  'fixtures/host/test/cms/redirects-admin.test.ts',
  'fixtures/host/test/cms/content-admin.test.ts',
  'fixtures/host/test/cms/text-rules-admin.test.ts',
  'fixtures/host/test/cms/media-pick-admin.test.ts',
  'fixtures/host/test/cms/focus-return.test.ts',
  'fixtures/host/test/cms/editor-failed.test.ts',
  'fixtures/host/test/cms/reference-paging-admin.test.ts',
  'fixtures/host/test/cms/cms-sections.test.ts',
  'fixtures/host/test/cms/site-live-preview.test.ts',
  'fixtures/host/test/cms/page-editor.test.ts',
  'fixtures/host/test/cms/share-link-admin.test.ts',
  'fixtures/host/test/cms/unsaved-changes.test.ts',
  'fixtures/host/test/cms/language-switch.test.ts',
  'fixtures/host/test/cms/screen-override.test.ts',
  'fixtures/host/test/cms/list-field-admin.test.ts',
  'fixtures/host/test/cms/private-fields-admin.test.ts',
  'fixtures/host/test/cms/rich-text-formats-admin.test.ts',
  'fixtures/host/test/cms/rich-text-images-admin.test.ts',
  'fixtures/host/test/cms/rich-text-links-admin.test.ts',
]

export default defineConfig({
  test: {
    projects: [
      {
        plugins: [vue()],
        resolve,
        ssr,
        test: {
          name: 'server',
          include: ['{packages,fixtures}/*/test/**/*.test.ts', 'test/**/*.test.ts'],
          exclude: adminTests,
          globalSetup,
          server,
        },
      },
      {
        plugins: [
          vue(),
          ...opulonUi({
            sources: [
              'packages/admin/src',
              'packages/emails/src',
              'packages/media/src/admin',
              'packages/cms/src/admin',
              'packages/users/src/admin',
            ],
          }),
        ],
        resolve,
        ssr,
        test: {
          name: 'admin',
          include: adminTests,
          environment: './test/happy-dom-server.ts',
          environmentOptions: {
            happyDOM: { settings: { navigation: { disableChildFrameNavigation: true } } },
          },
          expect: { poll: { timeout: 5000 } },
          testTimeout: 15_000,
          globalSetup,
          server,
        },
      },
    ],
  },
})
