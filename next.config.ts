import type { NextConfig } from 'next';

const config: NextConfig = {
  serverExternalPackages: ['better-sqlite3'],
  reactStrictMode: true,
  // Separate build dirs let demo and live builds coexist (NEXT_DIST_DIR=.next-live for live).
  distDir: process.env.NEXT_DIST_DIR || '.next',
};
export default config;
