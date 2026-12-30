/// <reference types="vite/client" />

declare module 'virtual:assets' {
  /** Path inside public/ to size and version (vite.config.ts). */
  const files: Record<string, [bytes: number, version: string]>;
  export default files;
}
