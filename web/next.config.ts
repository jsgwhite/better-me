import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The dev server is often reached over the LAN or the in-app preview browser
  // (127.0.0.1 / a private IP) rather than `localhost`. Next 16 blocks
  // cross-origin `/_next/*` dev requests by default, which silently kills HMR
  // and client hydration on those hosts. Dev-only; production is unaffected.
  allowedDevOrigins: ["127.0.0.1", "localhost", "192.168.1.168"],
};

export default nextConfig;
