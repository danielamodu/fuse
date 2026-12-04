import type { NextConfig } from 'next';

const nextConfig: NextConfig = {
  reactStrictMode: true,
  serverExternalPackages: [
    '@concordium/web-sdk',
    '@concordium/rust-bindings',
    '@x402/concordium',
    '@grpc/grpc-js',
  ],
  transpilePackages: ['fuse'],
};

export default nextConfig;
