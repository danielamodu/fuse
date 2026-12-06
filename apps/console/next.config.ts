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
};

export default nextConfig;
