/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SI_SPARK_CATHEDRAL_BG?: string;
  readonly VITE_HOME_HERO_V2?: string;
}

declare module 'pdfjs-dist/build/pdf.worker.min.mjs?url' {
  const src: string;
  export default src;
}
