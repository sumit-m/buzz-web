// What the page offers outside the app, as `globalThis.__BUZZ_WEB__`: the
// web-only plugins (key backup, dashboard) and the browser checks read it.

export type BuzzWeb = {
  viewer: string | undefined;
  relay: string;
  /** Recent broker warnings and errors, for support and checks. */
  diagnostics(): Promise<string[]>;
  /** The stored key as nsec, for Settings → Private key; needs the password. */
  revealKey(passphrase: string): Promise<string>;
  /** Whether this is the password that locks the key here (the dashboard
   * asks it before a download or a restore). */
  verifyPassword(passphrase: string): Promise<boolean>;
};

/** The page's `__BUZZ_WEB__`; none outside the web client. */
export const buzzWeb = () =>
  (globalThis as { __BUZZ_WEB__?: BuzzWeb }).__BUZZ_WEB__;
