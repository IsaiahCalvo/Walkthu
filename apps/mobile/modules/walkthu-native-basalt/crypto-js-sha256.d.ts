declare module "crypto-js/sha256" {
  /** Installed CryptoJS 4.2.0 string input uses UTF8; default output encoding is hexadecimal. */
  export default function SHA256(message: string): { toString(): string };
}
