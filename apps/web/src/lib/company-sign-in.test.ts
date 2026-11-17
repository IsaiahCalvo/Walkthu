import { describe, expect, it } from "vitest";
import { companyDomainFrom, companySignInErrorMessage } from "./company-sign-in";

describe("company sign-in helpers", () => {
  it("reduces an email, a domain or a pasted address to the bare domain", () => {
    expect(companyDomainFrom("jane@Acme.com")).toBe("acme.com");
    expect(companyDomainFrom(" acme.co.uk ")).toBe("acme.co.uk");
    expect(companyDomainFrom("https://www.acme.com/about?x=1")).toBe("acme.com");
    expect(companyDomainFrom("acme.com.")).toBe("acme.com");
  });

  it("answers empty for anything that can't be a domain", () => {
    expect(companyDomainFrom("")).toBe("");
    expect(companyDomainFrom("acme")).toBe("");
    expect(companyDomainFrom("not a domain")).toBe("");
    expect(companyDomainFrom(null)).toBe("");
  });

  it("never shows the raw server text", () => {
    expect(companySignInErrorMessage({ code: "saml_provider_disabled" }, "acme.com")).toContain(
      "isn't set up for acme.com yet",
    );
    expect(companySignInErrorMessage({ message: "SAML 2.0 is disabled" }, "")).toContain(
      "isn't set up yet",
    );
    expect(companySignInErrorMessage({ message: "upstream 502 at host-x" }, "acme.com")).toBe(
      "Company sign-in didn't work. Try again.",
    );
  });
});
