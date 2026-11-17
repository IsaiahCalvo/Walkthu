import type { MetadataRoute } from "next";
import { WALKTHRU_TAGLINE } from "@/lib/walkthru-words";

// App Router file-based metadata: Next serves this at /manifest.webmanifest and
// auto-injects <link rel="manifest">. The maskable PWA icons live in public/
// (copied from walkthrough-logo-kit/png/icon-{192,512}.png).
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
    ],
  };
}
