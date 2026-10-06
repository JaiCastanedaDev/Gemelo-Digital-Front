/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_USE_MOCKS?: string;
  readonly VITE_API_BASE_URL?: string;
  readonly VITE_REALTIME_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}

/** Ruta versionada del WASM de web-ifc (`/3d/<versión>/`), definida en vite.config.ts. */
declare const __TWIN_WASM_PATH__: string;
