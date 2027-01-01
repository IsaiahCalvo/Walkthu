// Inline styles support canvas and overlay positioning. HTTPS images and media support linked note content.
export const SECURITY_HEADERS: ReadonlyArray<{ key: string; value: string }> = [
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Strict-Transport-Security", value: "max-age=31536000; includeSubDomains" },
  {
    key: "Permissions-Policy",
    value:
      "camera=(self), microphone=(self), geolocation=(self), accelerometer=(self), gyroscope=(self), magnetometer=(self), payment=(), usb=()",
  },
  {
    key: "Content-Security-Policy",
    value: [
      "default-src 'self'",
      "script-src 'self' 'wasm-unsafe-eval' 'sha256-dLXzO+hmyrK0JOZPnhekSOme6cKqMuyI3/wiUvC/Omc=' https://challenges.cloudflare.com https://accounts.google.com/gsi/client https://apis.google.com",
      "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
      "font-src 'self' data: https://fonts.gstatic.com",
      "img-src 'self' data: blob: https:",
      "media-src 'self' data: blob: https:",
      "connect-src 'self' blob: data: https://cvamwtpsuvxvjdnotbeg.supabase.co wss://cvamwtpsuvxvjdnotbeg.supabase.co https://*.r2.cloudflarestorage.com https://graph.microsoft.com https://*.sharepoint.com https://*.1drv.com https://*.livefilestore.com https://*.microsoftpersonalcontent.com https://api.onedrive.com https://challenges.cloudflare.com https://accounts.google.com/gsi/ https://www.googleapis.com",
      "frame-src 'self' blob: https://challenges.cloudflare.com https://accounts.kalvoe.com https://www.youtube.com https://www.youtube-nocookie.com https://accounts.google.com/gsi/ https://docs.google.com https://drive.google.com",
      "worker-src 'self' blob:",
      "form-action 'self' https://cvamwtpsuvxvjdnotbeg.supabase.co https://accounts.google.com https://login.microsoftonline.com https://checkout.stripe.com https://billing.stripe.com",
      "frame-ancestors 'none'",
      "object-src 'none'",
      "base-uri 'self'",
    ].join("; "),
  },
];

const TEAMS_ANCESTORS = "frame-ancestors https://teams.microsoft.com https://*.teams.microsoft.com https://*.skype.com";

export function isTeamsRoute(pathname: string) {
  return pathname === "/teams" || pathname === "/teams/";
}

export function teamsContentSecurityPolicy(value: string) {
  return value.replace(/frame-ancestors[^;]*/, TEAMS_ANCESTORS);
}
