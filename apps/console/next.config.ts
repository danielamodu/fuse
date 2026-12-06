import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  serverExternalPackages: [
    '@concordium/web-sdk',
    '@concordium/rust-bindings',
    '@x402/concordium',
    '@grpc/grpc-js',
    'pg',
    'pg-native',
  ],
  transpilePackages: ['fuse-agent'],
  async rewrites() {
    const backendOrigin =
      process.env.FUSE_BACKEND_ORIGIN?.trim() ||
      (process.env.VERCEL === '1' ? 'https://fuse.13-60-129-92.sslip.io' : '');
    if (!backendOrigin) return [];
    const normalized = backendOrigin.replace(/\/$/, '');
    return {
      beforeFiles: [
        {
          source: '/api/:path*',
          destination: `${normalized}/api/:path*`,
        },
      ],
    };
  },
  async headers() {
    return [
      {
        source: '/art/:path*',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=31536000, immutable',
          },
        ],
      },
      {
        source: '/logo.png',
        headers: [
          {
            key: 'Cache-Control',
            value: 'public, max-age=31536000, immutable',
          },
        ],
      },
    ];
  },
};

export default nextConfig;
