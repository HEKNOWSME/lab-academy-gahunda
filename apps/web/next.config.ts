import type { NextConfig } from 'next';

// GitHub Codespaces shows the app at an address of its own, so Next has to be told that its forms are ours.
const { CODESPACE_NAME, GITHUB_CODESPACES_PORT_FORWARDING_DOMAIN: domain = 'app.github.dev' } = process.env;
const codespace = CODESPACE_NAME ? [`${CODESPACE_NAME}-3000.${domain}`] : [];

const config: NextConfig = {
  // Pages are a static shell with live parts streamed in; what is cached is said with 'use cache'.
  cacheComponents: true,
  // A link prefetches that shell once per route, not once per address.
  partialPrefetching: true,
  typedRoutes: true,
  allowedDevOrigins: codespace,
  // Without this, "next dev" writes an AGENTS.md. Lab 27 writes one of our own.
  agentRules: false,
  experimental: { agentUpgrade: false, serverActions: { allowedOrigins: codespace } },
};
export default config;
