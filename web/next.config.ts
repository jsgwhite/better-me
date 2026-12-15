import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // The dev server is often reached over the LAN or the in-app preview browser
  // (127.0.0.1 / a private IP) rather than `localhost`. Next 16 blocks
  // cross-origin `/_next/*` dev requests by default, which silently kills HMR
  // and client hydration on those hosts. Dev-only; production is unaffected.
  allowedDevOrigins: ["127.0.0.1", "localhost", "192.168.1.168"],

  // The Analysis place (#95) took over the Calendar (/artefacts, and /timeline
  // before it) and the Habits analysis pages. Old links keep working; the
  // query string (?view=, ?month=, ?area=) is passed through as it is.
  async redirects() {
    return [
      { source: "/artefacts", destination: "/analysis", permanent: false },
      { source: "/timeline", destination: "/analysis?view=calendar", permanent: false },
      { source: "/goals/analysis", destination: "/analysis/areas", permanent: false },
      { source: "/goals/analysis/patterns", destination: "/analysis/patterns", permanent: false },
    ];
  },
};

export default nextConfig;
