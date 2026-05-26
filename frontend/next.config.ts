import type { NextConfig } from "next";

import { LEGACY_ROUTE_REDIRECTS } from './lib/routes';

const nextConfig: NextConfig = {
  transpilePackages: ['superdoc', '@superdoc-dev/react'],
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
