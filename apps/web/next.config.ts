import type { NextConfig } from "next";

const config: NextConfig = {
  transpilePackages: ["@walkthrough/shared"],
  experimental: {
    serverActions: {
      // Defensive headroom for metadata Server Actions. File bytes go via signed
      // upload URL + XHR (see plan 02), NOT through Server Actions.
      bodySizeLimit: "2mb",
    },
  },
};

export default config;
