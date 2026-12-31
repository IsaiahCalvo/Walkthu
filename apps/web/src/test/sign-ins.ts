// Made-up sign-ins for tests (KAL-1086): one that waits for its code, and whole ones.

const part = (value: unknown) => Buffer.from(JSON.stringify(value)).toString("base64url");

export type SignInShape = {
  id?: string;
  aal?: "aal1" | "aal2";
  /** How they signed in. */
  method?: string;
  /** The account has an authenticator app. */
  twoStep?: boolean;
  alg?: string;
  name?: string;
};

export function signIn({ id = "olive", aal = "aal1", method = "password", twoStep = true, alg = "HS256", name = "key" }: SignInShape = {}) {
  const now = Math.floor(Date.now() / 1000);
  const user = {
    id,
    email: `${id}@example.com`,
    factors: twoStep ? [{ id: "phone", status: "verified", factor_type: "totp" }] : [],
  };
  const claims = { sub: id, aal, amr: [{ method, timestamp: now }], exp: now + 3600, name };
  return {
    access_token: `${part({ alg, kid: "k", typ: "JWT" })}.${part(claims)}.c2lnbmF0dXJl`,
    refresh_token: `refresh-${name}`,
    token_type: "bearer",
    expires_in: 3600,
    expires_at: now + 3600,
    user,
  };
}

/** Right password, no code yet. */
export const halfSignIn = (shape: SignInShape = {}) => signIn({ name: "half", ...shape });
