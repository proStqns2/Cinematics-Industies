/// <reference types="vite/client" />

interface ImportMetaEnv {
  readonly VITE_SI_SPARK_CATHEDRAL_BG?: string;
}

declare module 'pdfjs-dist/build/pdf.worker.min.mjs?url' {
  const src: string;
  export default src;
}
