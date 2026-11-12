import type { MetadataRoute } from "next";
import { NIGHTLY_NAME, webReleaseChannel } from "@/lib/release-channel";

// App Router file-based metadata: Next serves this at /manifest.webmanifest and
// auto-injects <link rel="manifest">. The maskable PWA icons live in public/
// (copied from walkthrough-logo-kit/png/icon-{192,512}.png).
export default function manifest(): MetadataRoute.Manifest {
  const name =
    webReleaseChannel() === "nightly" ? NIGHTLY_NAME : "Walkthrough";
  return {
    name,
    short_name: name,
    description:
      "Capture site visits as spatial records, not scattered files.",
    start_url: "/",
    display: "standalone",
    background_color: "#0f1115",
    theme_color: "#0f1115",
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
