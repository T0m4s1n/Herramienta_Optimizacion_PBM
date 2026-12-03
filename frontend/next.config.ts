import type { NextConfig } from "next";

import { LEGACY_ROUTE_REDIRECTS } from './lib/routes';

const nextConfig: NextConfig = {
  // Imagen Docker de AWS (frontend/Dockerfile) → servidor standalone.
  // Railway sigue usando `next start`, por eso es opt-in.
  output: process.env.NEXT_OUTPUT_STANDALONE === '1' ? 'standalone' : undefined,
  transpilePackages: ['superdoc', '@superdoc-dev/react'],
  // Vue compile-time flags for superdoc (Turbopack + webpack)
  compiler: {
    define: {
      __VUE_OPTIONS_API__: true,
      __VUE_PROD_DEVTOOLS__: false,
      __VUE_PROD_HYDRATION_MISMATCH_DETAILS__: false,
    },
  },
  turbopack: {},
  /**
   * Legal legacy paths and Spanish app routes → English paths (permanent 308).
   */
  async redirects() {
    return [
      { source: '/privacy', destination: '/legal#privacidad', permanent: true },
      { source: '/terms', destination: '/legal#terminos', permanent: true },
      ...LEGACY_ROUTE_REDIRECTS.map(({ source, destination }) => ({
        source,
        destination,
        permanent: true,
      })),
    ];
  },
};

export default nextConfig;
