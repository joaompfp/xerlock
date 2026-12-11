/// <reference types="vite/client" />

/** The build's own version (package.json), stamped in by vite.config.ts. */
declare const __APP_VERSION__: string

interface ImportMetaEnv {
  /** 'local' builds the in-browser parser (Pyodide); anything else posts to /api/upload. */
  readonly VITE_PARSER?: string
}

interface ImportMeta {
  readonly env: ImportMetaEnv
}
