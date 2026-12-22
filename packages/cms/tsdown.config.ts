import { defineConfig } from 'tsdown'
import vue from 'unplugin-vue/rolldown'

const splitForFirstLoad = ['src/definitions.ts']

export default defineConfig({
  entry: [
    'src/index.ts',
    'src/api.ts',
    'src/server/index.ts',
    'src/admin/index.ts',
    'src/admin/screens.ts',
    'src/site/index.ts',
    'src/site/nuxt.ts',
    ...splitForFirstLoad,
  ],
  format: 'esm',
  plugins: [vue({ isProduction: true })],
  dts: { vue: true },
  // Kit components stay imports of their canonical specifiers, so host overrides reach them.
  external: [/^@opulonjs\//, /^@tanstack\//, /^@tiptap\//, /^virtual:/],
})
