import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  transpilePackages: ['superdoc', '@superdoc-dev/react'],
  /**
   * Redirects de rutas legales antiguas hacia el documento unificado /legal.
   * Mantienen los anchors estables para que cualquier link externo siga
   * apuntando a la sección correcta. 308 = permanente; el browser cachea la
   * regla y se resuelve a nivel de edge (no carga React).
   */
  async redirects() {
    return [
      { source: '/privacy', destination: '/legal#privacidad', permanent: true },
      { source: '/terms', destination: '/legal#terminos', permanent: true },
    ];
  },
};

export default nextConfig;
