import type { NextConfig } from "next";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { validateStripeDeploymentEnv } from "./src/lib/stripe-deployment-env";
import { createStorageSignedUrlRewrite } from "./src/lib/storage-signed-url-proxy";

validateStripeDeploymentEnv();

const workspaceRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  "../..",
);

const config: NextConfig = {
  async headers() {
    return [{
      // Only content-hashed code is immutable. The fixed editor entry and
      // stylesheet must revalidate so an existing tab can find a new release.
      source: "/notes-engine/chunks/:chunk([A-Za-z0-9_.-]+-[A-Za-z0-9_-]{8}).js",
      headers: [{ key: "Cache-Control", value: "public, max-age=31536000, immutable" }],
    }];
  },
  async rewrites() {
    // Keep PDF HEAD/Range traffic in the routing layer. A route handler would
    // re-run app authorization and Storage signing for every pdf.js chunk.
    const storageRewrite = createStorageSignedUrlRewrite(
      process.env.NEXT_PUBLIC_SUPABASE_URL,
    );
    return storageRewrite ? [storageRewrite] : [];
  },
  turbopack: {
    root: workspaceRoot,
  },
  transpilePackages: ["@walkthrough/shared"],
  devIndicators: false,
  experimental: {
    serverActions: {
      // Defensive headroom for metadata Server Actions. File bytes go via signed
      // upload URL + XHR (see plan 02), NOT through Server Actions.
      bodySizeLimit: "2mb",
    },
    // Next 16 default for client-side route cache (`dynamic`) is 0s — every
    // back-nav refetches the route, which re-mounts the walkthrough viewer
    // and forces the PDF to re-rasterize. Bump to 30 min so Home → Walkthrough
    // → Home → Walkthrough cycles reuse the client-side route cache instead of
    // doing a full reload.
    staleTimes: {
      dynamic: 1800,
      static: 1800,
    },
  },
};

export default config;
