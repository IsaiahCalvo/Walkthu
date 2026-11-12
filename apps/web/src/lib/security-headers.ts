// Browser safety settings sent with every page and API answer, matching the
// site-wide set Survey sends (Survey vercel.json). Kept deliberately small:
//   - no framing by other sites (clickjacking), no MIME sniffing,
//   - referrer trimmed to the origin when leaving the site,
//   - HTTPS only for a year,
//   - camera and microphone for this site only (photos, audio capture);
//     location and motion sensors for this site only ("you are here"),
//   - no plugins, and <base> cannot point elsewhere.
// A full script/connect allow list is left out on purpose: Next's inline
// scripts, Supabase, Stripe and R2 would all need entries, and a missed one
// breaks the app silently.
export const SECURITY_HEADERS: ReadonlyArray<{ key: string; value: string }> = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Strict-Transport-Security", value: "max-age=31536000" },
  {
    key: "Permissions-Policy",
    value:
      "camera=(self), microphone=(self), geolocation=(self), accelerometer=(self), gyroscope=(self), magnetometer=(self), payment=(), usb=()",
  },
  {
    key: "Content-Security-Policy",
    value: "frame-ancestors 'none'; object-src 'none'; base-uri 'self'",
  },
];
