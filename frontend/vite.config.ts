import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import tailwindcss from '@tailwindcss/vite';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';

const frontendRoot = dirname(fileURLToPath(import.meta.url));
const repositoryRoot = resolve(frontendRoot, '..');
const outputDirectory = resolve(repositoryRoot, 'admin-v2');
const expectedOutputDirectory = resolve(frontendRoot, '../admin-v2');

if (outputDirectory !== expectedOutputDirectory) {
  throw new Error('Refusing to build outside the isolated admin-v2 directory.');
}

export default defineConfig({
  root: frontendRoot,
  base: '/admin-v2/',
  plugins: [react(), tailwindcss()],
  build: {
    outDir: outputDirectory,
    emptyOutDir: true,
    assetsDir: 'assets',
    manifest: true,
    sourcemap: false,
    assetsInlineLimit: 0,
  },
  server: {
    host: '0.0.0.0',
    port: 5174,
    strictPort: true,
  },
});