import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  serverExternalPackages: ['unpdf'],
  outputFileTracingIncludes: {
    '/api/**/*': ['./data/knowledge/**/*', './data/source/**/*'],
  },
  images: {
    unoptimized: true,
  },
};

export default nextConfig;
