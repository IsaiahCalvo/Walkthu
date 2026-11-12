import { describe, expect, it } from "vitest";
import { SECURITY_HEADERS } from "./security-headers";

const header = (key: string) => SECURITY_HEADERS.find((h) => h.key === key)?.value;

describe("security headers", () => {
  it("blocks framing, sniffing and plugins, and forces HTTPS", () => {
    expect(header("X-Frame-Options")).toBe("DENY");
    expect(header("X-Content-Type-Options")).toBe("nosniff");
    expect(header("Strict-Transport-Security")).toMatch(/max-age=31536000/);
    expect(header("Content-Security-Policy")).toBe(
      "frame-ancestors 'none'; object-src 'none'; base-uri 'self'",
    );
  });

  it("keeps camera, microphone and sensors working for Walkthru itself", () => {
    const policy = header("Permissions-Policy") ?? "";
    for (const feature of ["camera", "microphone", "geolocation", "accelerometer", "gyroscope", "magnetometer"]) {
      expect(policy).toContain(`${feature}=(self)`);
    }
  });

  it("does not restrict scripts or connections (would break Next, Supabase, Stripe, R2)", () => {
    expect(header("Content-Security-Policy")).not.toMatch(/script-src|connect-src|default-src/);
  });
});
