/// <reference types="vite/client" />

declare module 'virtual:host' {
  /** The place this build runs in (src/host/). */
  const host: import('./host/Host').Host;
  export default host;
}

declare module 'virtual:assets' {
  /** Path inside public/ to size and version (vite.config.ts). */
  const files: Record<string, [bytes: number, version: string]>;
  export default files;
}
