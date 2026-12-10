import path from 'node:path';
import { fileURLToPath } from 'node:url';

const portalRoot = path.dirname(fileURLToPath(import.meta.url));

/** @type {import('next').NextConfig} */
const nextConfig = {
  reactStrictMode: true,
  outputFileTracingRoot: path.resolve(portalRoot, '../..'),
  async rewrites() {
    const apiBase = (process.env.SI_STUDIO_API_ORIGIN || process.env.NEXT_PUBLIC_API_ORIGIN || 'https://cinematics-industies.vercel.app').replace(/\/$/, '');
    return [
      {
        source: '/api/v1/:path*',
        destination: `${apiBase}/api/v1/:path*`,
      },
    ];
  },
};

export default nextConfig;
