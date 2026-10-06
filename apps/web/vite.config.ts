import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig } from 'vite';
import { twinAssetsVersion } from './scripts/twin-assets.mjs';

const root = fileURLToPath(new URL('.', import.meta.url));

export default defineConfig({
  plugins: [react()],
  define: { __TWIN_WASM_PATH__: JSON.stringify(`/3d/${twinAssetsVersion(root)}/`) },
  server: { port: 5173, strictPort: true },
});
