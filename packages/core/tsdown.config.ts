import { defineConfig } from 'tsdown'

const splitForFirstLoad = ['src/me.ts']

export default defineConfig({
  entry: [
    'src/index.ts',
    'src/api.ts',
    'src/workers.ts',
    'src/turnstile.ts',
    'src/cli.ts',
    ...splitForFirstLoad,
  ],
  format: 'esm',
  dts: true,
})
