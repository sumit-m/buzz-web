// Settings → Private key: the web client's key backup. The broker keeps the
// key in this browser, encrypted with the user's password (web/broker/
// vault.ts); this card asks for the password again, then shows the key with
// Show, Copy and Download, as the sign-up's Save your key screen does.
import { type FormEvent, useEffect, useState } from "react";
import type { PluginModule } from "../../src/plugins/api";
import { writeClipboardSecret } from "../../src/shared/clipboard";
import {
  CopyIcon,
  DownloadIcon,
  EyeIcon,
  EyeSlashIcon,
  LockIcon,
} from "../../src/shared/design-system/icons";
import { Button } from "../../src/shared/design-system/ui/Button";
import { Input } from "../../src/shared/design-system/ui/Input";
import styles from "./KeyBackup.module.css";

export const inject = ["settingsCards"];

type Reveal = (passphrase: string) => Promise<string>;

/** A shown key is masked again after this. */
const SHOWN_MS = 60_000;

function KeyBackup({ reveal }: { reveal: Reveal }) {
  const [password, setPassword] = useState("");
  const [key, setKey] = useState("");
  const [shown, setShown] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [copied, setCopied] = useState(false);

  // The key leaves the screen when the tab is hidden.
  useEffect(() => {
    const hide = () => {
      if (!document.hidden) return;
      setKey("");
      setShown(false);
    };
    document.addEventListener("visibilitychange", hide);
    return () => document.removeEventListener("visibilitychange", hide);
  }, []);

  useEffect(() => {
    if (!shown) return;
    const timer = setTimeout(() => setShown(false), SHOWN_MS);
    return () => clearTimeout(timer);
  }, [shown]);

  function copy() {
    setError("");
    writeClipboardSecret(key).then(
      () => {
        setCopied(true);
        setTimeout(() => setCopied(false), 2000);
      },
      () =>
        setError(
          "The browser did not allow the copy. Show the key and copy it yourself, or download it.",
        ),
    );
  }

  async function unlock(event: FormEvent) {
    event.preventDefault();
    if (!password) return setError("Enter your password.");
    setBusy(true);
    setError("");
    try {
      setKey(await reveal(password));
      setPassword("");
    } catch (reason) {
      setError((reason as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function download() {
    const url = URL.createObjectURL(
      new Blob([`${key}\n`], { type: "text/plain" }),
    );
    Object.assign(document.createElement("a"), {
      href: url,
      download: `buzz-private-key-${location.hostname}.txt`,
    }).click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  const hidden = `${key.slice(0, 9)}${"•".repeat(16)}${key.slice(-4)}`;
  return (
    <div className="flex flex-col gap-3">
      <p className="text-body-sm text-secondary">
        Your private key is your account. Save it somewhere safe. You will need
        it to sign in on another browser, or here again if you clear this
        browser’s data.
      </p>
      {key ? (
        <>
          <output className={styles.key} aria-label="Private key">
            {shown ? key : hidden}
          </output>
          <div className={styles.row}>
            <Button size="sm" onClick={() => setShown(!shown)}>
              {shown ? (
                <EyeSlashIcon aria-hidden="true" />
              ) : (
                <EyeIcon aria-hidden="true" />
              )}
              {shown ? "Hide" : "Show"}
            </Button>
            <Button size="sm" onClick={copy}>
              <CopyIcon aria-hidden="true" />
              {copied ? "Copied" : "Copy"}
            </Button>
            <Button size="sm" onClick={download}>
              <DownloadIcon aria-hidden="true" />
              Download
            </Button>
            <Button
              size="sm"
              variant="ghost"
              onClick={() => {
                setKey("");
                setShown(false);
              }}
            >
              Done
            </Button>
          </div>
        </>
      ) : (
        <form className={styles.row} onSubmit={(event) => void unlock(event)}>
          <div className="min-w-0 flex-1">
            <Input
              type="password"
              aria-label="Password"
              placeholder="Your Buzz password"
              autoComplete="current-password"
              value={password}
              onValueChange={(value) => {
                setPassword(value);
                setError("");
              }}
            />
          </div>
          <Button type="submit" variant="prominent" loading={busy}>
            Show my key
          </Button>
        </form>
      )}
      {error && (
        <p role="alert" className="text-body-sm text-danger">
          {error}
        </p>
      )}
      <p className="text-body-sm text-secondary">
        Buzz keeps your private key in this browser, encrypted with your
        password. Buzz cannot recover it.
      </p>
    </div>
  );
}

export const apply: PluginModule["apply"] = (ctx) => {
  const reveal = (globalThis as { __BUZZ_WEB__?: { revealKey?: Reveal } })
    .__BUZZ_WEB__?.revealKey;
  if (!reveal) return;
  ctx.settingsCards.register({
    id: "key-backup",
    title: "Private key",
    icon: LockIcon,
    component: () => <KeyBackup reveal={reveal} />,
  });
};
