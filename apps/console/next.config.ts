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
