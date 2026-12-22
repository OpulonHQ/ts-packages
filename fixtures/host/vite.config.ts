import { editorChunkGroup, opulonAdmin } from '@opulonjs/admin/vite'
import { join } from 'node:path'
import { defineConfig } from 'vite'
import { brand } from './admin/brand.ts'
import { components } from './admin/override-components.ts'

// The admin SPA: admin/ builds into public/admin, which the Worker serves as static assets.
export default defineConfig({
  root: 'admin',
  plugins: [
    opulonAdmin({
      brand,
      sources: [join(import.meta.dirname, 'modules')],
      overrides: { components },
    }),
  ],
  build: {
    outDir: '../public/admin',
    emptyOutDir: true,
    manifest: true,
    rolldownOptions: { output: { codeSplitting: { groups: [editorChunkGroup] } } },
  },
})
