import type { MetadataRoute } from "next";
import { WALKTHRU_TAGLINE } from "@/lib/walkthru-words";

// Served at /manifest.webmanifest. The icons in public/ come from the suite's
// one icon source (Survey brand/icons), pulled by scripts/sync-brand-icons.mjs.
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Walkthru",
    short_name: "Walkthru",
    description:
      WALKTHRU_TAGLINE,
    start_url: "/",
    display: "standalone",
    background_color: "#1c1c1e",
    theme_color: "#131315",
    icons: [
      {
        src: "/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icon-maskable-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
