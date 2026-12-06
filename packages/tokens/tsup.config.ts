import { defineConfig } from 'tsup';
import { copyFileSync } from 'fs';
import { join } from 'path';

export default defineConfig({
  entry: ['src/index.ts', 'src/tailwind-config.ts'],
  format: ['esm', 'cjs'],
  dts: true,
  splitting: false,
  sourcemap: true,
  clean: true,
  external: ['tailwindcss'],
  onSuccess: () => {
    copyFileSync(join(__dirname, 'src/design-tokens.json'), join(__dirname, 'dist/design-tokens.json'));
    copyFileSync(join(__dirname, 'src/graph-tokens.css'), join(__dirname, 'dist/graph-tokens.css'));
  },
});