import { fileURLToPath } from 'node:url';
import react from '@vitejs/plugin-react';
import { defineConfig, loadEnv } from 'vite';
import { cspMetaPlugin } from './src/app/csp';
import { twinAssetsVersion } from './scripts/twin-assets.mjs';

const root = fileURLToPath(new URL('.', import.meta.url));

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, root, 'VITE_');
  return {
    plugins: [react(), cspMetaPlugin(env)],
    define: { __TWIN_WASM_PATH__: JSON.stringify(`/3d/${twinAssetsVersion(root)}/`) },
    server: { port: 5173, strictPort: true },
  };
});
