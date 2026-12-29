// The sign-in screens the page shows before the app: unlock, Welcome with an
// invite, create a key or bring one, and Save your key.
import type { Broker } from "./broker-link.ts";
import { readInvite } from "./invite-code.ts";
import type { BrokerState, Command } from "./protocol.ts";

type FieldOptions = {
  type?: "password" | "text";
  autocomplete: AutoFill;
  placeholder: string;
  spellcheck?: boolean;
  value?: string;
};

function field(
  label: string,
  { type, autocomplete, placeholder, spellcheck, value }: FieldOptions,
) {
  const wrapper = document.createElement("label");
  wrapper.append(label);
  const element = document.createElement("input");
  element.type = type ?? "password";
  element.autocomplete = autocomplete;
  element.placeholder = placeholder;
  if (spellcheck !== undefined) element.spellcheck = spellcheck;
  if (value) element.value = value;
  wrapper.append(element);
  return { wrapper, element };
}

/** The card the sign-in and start-up screens share: the bee and a title, a
 * body, and an optional footer. */
function card(heading: string) {
  const form = document.createElement("form");
  const header = document.createElement("header");
  const mark = Object.assign(document.createElement("img"), {
    src: "/buzz-mark.svg",
    alt: "",
  });
  const title = Object.assign(document.createElement("h1"), {
    textContent: heading,
  });
  header.append(mark, title);
  const body = document.createElement("div");
  body.className = "buzz-unlock-body";
  form.append(header, body);
  return { form, body };
}

const paragraph = (text: string, className: string) =>
  Object.assign(document.createElement("p"), { textContent: text, className });

/** Tabler outline icons, for the key screen's actions. */
const ICONS = {
  eye: [
    "M10 12a2 2 0 1 0 4 0a2 2 0 0 0 -4 0",
    "M21 12c-2.4 4 -5.4 6 -9 6c-3.6 0 -6.6 -2 -9 -6c2.4 -4 5.4 -6 9 -6c3.6 0 6.6 2 9 6",
  ],
  eyeOff: [
    "M10.585 10.587a2 2 0 0 0 2.829 2.828",
    "M16.681 16.673a8.717 8.717 0 0 1 -4.681 1.327c-3.6 0 -6.6 -2 -9 -6c1.272 -2.12 2.712 -3.678 4.32 -4.674m2.86 -1.146a9.055 9.055 0 0 1 1.82 -.18c3.6 0 6.6 2 9 6c-.666 1.11 -1.379 2.067 -2.138 2.87",
    "M3 3l18 18",
  ],
  copy: [
    "M7 9.667a2.667 2.667 0 0 1 2.667 -2.667h8.666a2.667 2.667 0 0 1 2.667 2.667v8.666a2.667 2.667 0 0 1 -2.667 2.667h-8.666a2.667 2.667 0 0 1 -2.667 -2.667l0 -8.666",
    "M4.012 16.737a2.005 2.005 0 0 1 -1.012 -1.737v-10c0 -1.1 .9 -2 2 -2h10c.75 0 1.158 .385 1.5 1",
  ],
  back: ["M5 12l14 0", "M5 12l6 6", "M5 12l6 -6"],
  download: [
    "M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2 -2v-2",
    "M7 11l5 5l5 -5",
    "M12 4l0 12",
  ],
};

function icon(paths: string[]) {
  const svg = document.createElementNS("http://www.w3.org/2000/svg", "svg");
  svg.setAttribute("viewBox", "0 0 24 24");
  svg.setAttribute("aria-hidden", "true");
  for (const d of paths) {
    const path = document.createElementNS("http://www.w3.org/2000/svg", "path");
    path.setAttribute("d", d);
    svg.append(path);
  }
  return svg;
}

function action(label: string, paths: string[]) {
  const button = Object.assign(document.createElement("button"), {
    type: "button",
    className: "buzz-unlock-action",
  });
  const text = document.createElement("span");
  text.textContent = label;
  button.append(icon(paths), text);
  return {
    button,
    set(next: string, nextPaths: string[]) {
      text.textContent = next;
      button.firstElementChild?.replaceWith(icon(nextPaths));
    },
  };
}

/** Relay refusals of an invite, and of a key that isn't a member. */
const REFUSALS: Record<string, string> = {
  invite_invalid:
    "This invite code is not valid. It may have been revoked, or be for another community.",
  invite_expired:
    "This invite has expired. Ask a community admin for a new one.",
  invite_exhausted:
    "This invite has been used up. Ask a community admin for a new one.",
  not_member:
    "This key is not a member of this community. Go back and join with an invite code.",
};

/** The invite code a page load of `/invite/<code>` carries, taken off the
 * address so the app starts at `/`. */
export function inviteFromAddress() {
  const match = /^\/invite\/([^/]+)\/?$/.exec(location.pathname);
  if (!match) return "";
  history.replaceState(null, "", "/");
  try {
    return decodeURIComponent(match[1] ?? "");
  } catch {
    return "";
  }
}

type Mode = "unlock" | "welcome" | "create" | "invited-key" | "member";

/** Resolves once the broker holds an unlocked key. Without one stored, a new
 * person starts at Welcome (display name and invite code), then makes or
 * brings a key, which is stored only once the relay admits it; a member on a
 * new browser signs in with their key, no invite. */
export function unlockScreen(
  broker: Broker,
  initial: BrokerState,
  linkedCode: string,
): Promise<BrokerState> {
  return new Promise((resolve) => {
    const root = document.createElement("div");
    root.className = "buzz-unlock";
    document.body.append(root);
    let mode: Mode = initial.stored ? "unlock" : "welcome";
    let failure = "";
    /** Which field the failure is about, when it's one on Welcome. */
    let failed: "name" | "code" | undefined;
    const draft = { name: "", code: linkedCode };

    const finish = (state: BrokerState) => {
      root.remove();
      resolve(state);
    };

    /** Save your key: the new key, partly hidden, with Show, Copy and Download. */
    const keyScreen = (state: BrokerState, nsec: string) => {
      root.replaceChildren();
      const { form, body } = card("Save your key");
      const hidden = `${nsec.slice(0, 9)}${"•".repeat(16)}${nsec.slice(-4)}`;
      const shown = Object.assign(document.createElement("output"), {
        className: "buzz-unlock-key",
        textContent: hidden,
      });
      const label = document.createElement("div");
      label.className = "buzz-unlock-label";
      label.textContent = "Private key";
      const show = action("Show", ICONS.eye);
      const copy = action("Copy", ICONS.copy);
      const download = action("Download", ICONS.download);
      let visible = false;
      show.button.onclick = () => {
        visible = !visible;
        shown.textContent = visible ? nsec : hidden;
        show.set(visible ? "Hide" : "Show", visible ? ICONS.eyeOff : ICONS.eye);
      };
      copy.button.onclick = () =>
        void navigator.clipboard.writeText(nsec).then(
          () => {
            copy.set("Copied", ICONS.copy);
            setTimeout(() => copy.set("Copy", ICONS.copy), 2000);
          },
          () => {},
        );
      download.button.onclick = () => {
        const url = URL.createObjectURL(
          new Blob([`${nsec}\n`], { type: "text/plain" }),
        );
        Object.assign(document.createElement("a"), {
          href: url,
          download: `buzz-private-key-${location.hostname}.txt`,
        }).click();
        setTimeout(() => URL.revokeObjectURL(url), 1000);
      };
      const actions = document.createElement("div");
      actions.className = "buzz-unlock-actions";
      actions.append(show.button, copy.button, download.button);
      const key = document.createElement("div");
      key.className = "buzz-unlock-field";
      key.append(label, shown, actions);
      body.append(
        paragraph(
          "Your private key has been created. Save it somewhere safe. You will need it to sign in on another browser, or here again if you clear this browser’s data.",
          "buzz-unlock-lead",
        ),
        key,
        paragraph(
          "Buzz keeps your private key in this browser, encrypted with your password. Buzz cannot recover it.",
          "buzz-unlock-hint",
        ),
      );
      const footer = document.createElement("footer");
      const submit = Object.assign(document.createElement("button"), {
        type: "submit",
        className: "buzz-unlock-primary",
        textContent: "Continue",
      });
      footer.append(submit);
      form.append(footer);
      form.onsubmit = (event) => {
        event.preventDefault();
        finish(state);
      };
      root.append(form);
      submit.focus();
    };

    const render = () => {
      root.replaceChildren();
      const heading = {
        unlock: "Unlock Buzz",
        welcome: "Welcome to Buzz",
        create: "Create your account",
        "invited-key": "Sign in with your key",
        member: "Sign in with your key",
      }[mode];
      const { form, body } = card(heading);
      form.noValidate = true;
      const error = paragraph(failure, "buzz-unlock-alert");
      error.setAttribute("role", "alert");
      const submit = Object.assign(document.createElement("button"), {
        type: "submit",
        className: "buzz-unlock-primary",
      });
      const name = field("Display name", {
        type: "text",
        autocomplete: "off",
        placeholder: "Your name",
        value: draft.name,
      });
      const code = field("Invite code", {
        type: "text",
        autocomplete: "off",
        placeholder: "Invite code or link",
        spellcheck: false,
        value: draft.code,
      });
      const secret = field("Private key", {
        autocomplete: "off",
        placeholder: "nsec1…",
        spellcheck: false,
      });
      const password = field(
        mode === "unlock" || mode === "create" ? "Password" : "Set password",
        {
          autocomplete: mode === "unlock" ? "current-password" : "new-password",
          placeholder: mode === "unlock" ? "Password" : "At least 8 characters",
        },
      );
      const confirm = field("Confirm password", {
        autocomplete: "new-password",
        placeholder: "Repeat password",
      });
      const footer = document.createElement("footer");
      /** A switch to another screen; with `paths`, an icon named `label`. */
      const offer = (label: string, next: Mode, paths?: string[]) => {
        const button = Object.assign(document.createElement("button"), {
          type: "button",
          className: paths
            ? "buzz-unlock-switch buzz-unlock-icon"
            : "buzz-unlock-switch",
        });
        if (paths) {
          button.setAttribute("aria-label", label);
          button.title = label;
          button.append(icon(paths));
        } else button.textContent = label;
        button.onclick = () => {
          mode = next;
          failure = "";
          failed = undefined;
          render();
        };
        footer.append(button);
      };
      const lockedLead = paragraph(
        "Paste your private key. Buzz locks it with a password and keeps it in this browser.",
        "buzz-unlock-lead",
      );

      if (mode === "unlock") {
        submit.textContent = "Unlock";
        body.append(
          paragraph(
            "Enter the password you set for Buzz in this browser.",
            "buzz-unlock-lead",
          ),
          password.wrapper,
        );
        if (failure) password.element.setAttribute("aria-invalid", "true");
        offer("Use a different key", "member");
      } else if (mode === "welcome") {
        submit.textContent = "Continue";
        body.append(
          paragraph(
            "Join this community with an invite. Enter your display name and invite code.",
            "buzz-unlock-lead",
          ),
          name.wrapper,
          code.wrapper,
          paragraph(
            "No code? Ask a community admin for an invite link.",
            "buzz-unlock-hint",
          ),
        );
        if (failed === "name")
          name.element.setAttribute("aria-invalid", "true");
        if (failed === "code")
          code.element.setAttribute("aria-invalid", "true");
        offer("I’m already a member", "member");
      } else if (mode === "create") {
        submit.textContent = "Create account";
        body.append(
          paragraph(
            "Buzz creates your account key and keeps it in this browser, locked with a password you choose. The password never leaves this device.",
            "buzz-unlock-lead",
          ),
          password.wrapper,
          confirm.wrapper,
          paragraph(
            "Buzz cannot reset it. If you forget it, sign in again with your private key.",
            "buzz-unlock-hint",
          ),
        );
        offer("Back", "welcome", ICONS.back);
        offer("I already have a key", "invited-key");
      } else {
        submit.textContent = "Sign in";
        body.append(
          lockedLead,
          secret.wrapper,
          password.wrapper,
          confirm.wrapper,
        );
        if (mode === "invited-key") offer("Back", "create");
        else offer("Back", initial.stored ? "unlock" : "welcome");
      }
      body.append(error);
      footer.append(submit);
      form.append(footer);

      form.onsubmit = async (event) => {
        event.preventDefault();
        error.textContent = "";
        for (const input of form.querySelectorAll("input"))
          input.removeAttribute("aria-invalid");
        if (mode === "welcome") {
          draft.name = name.element.value.trim();
          draft.code = code.element.value.trim();
          const invite = readInvite(draft.code);
          const problem = !draft.name
            ? ([name, "Enter your display name."] as const)
            : draft.name.length > 100
              ? ([name, "Use 100 characters or fewer."] as const)
              : invite.problem
                ? ([code, invite.problem] as const)
                : undefined;
          if (problem) {
            const [input, message] = problem;
            error.textContent = message;
            input.element.setAttribute("aria-invalid", "true");
            input.element.focus();
            return;
          }
          draft.code = invite.code ?? "";
          mode = "create";
          failure = "";
          failed = undefined;
          render();
          return;
        }
        // Checked here, not by the browser, so no native hints show.
        const keyed = mode === "invited-key" || mode === "member";
        const problem = (
          [
            [
              keyed && !secret.element.value.trim(),
              secret,
              "Paste your private key.",
            ],
            [
              !password.element.value,
              password,
              mode === "unlock" ? "Enter your password." : "Choose a password.",
            ],
            [
              mode !== "unlock" && password.element.value.length < 8,
              password,
              "Use at least 8 characters.",
            ],
            [
              mode !== "unlock" &&
                password.element.value !== confirm.element.value,
              confirm,
              "The passwords do not match.",
            ],
          ] as const
        ).find(([failedCheck]) => failedCheck);
        if (problem) {
          const [, input, message] = problem;
          error.textContent = message;
          input.element.setAttribute("aria-invalid", "true");
          input.element.focus();
          return;
        }
        submit.disabled = true;
        submit.textContent =
          mode === "unlock"
            ? "Unlocking…"
            : mode === "create"
              ? "Creating…"
              : "Signing in…";
        const passphrase = password.element.value;
        try {
          const command: Command =
            mode === "unlock"
              ? { type: "unlock", passphrase }
              : mode === "member"
                ? { type: "import", secret: secret.element.value, passphrase }
                : {
                    type: "join",
                    ...(mode === "invited-key"
                      ? { secret: secret.element.value }
                      : {}),
                    passphrase,
                    code: draft.code,
                    name: draft.name,
                  };
          const state = await broker.call<BrokerState>(command);
          secret.element.value = "";
          if (mode !== "create") return finish(state);
          const nsec = await broker
            .call<string>({ type: "reveal", passphrase })
            .catch(() => "");
          if (nsec) keyScreen(state, nsec);
          else finish(state);
        } catch (reason) {
          const message = (reason as Error).message;
          failure = REFUSALS[message] ?? message;
          if (message.startsWith("invite_")) {
            mode = "welcome";
            failed = "code";
          }
          render();
        }
      };
      root.append(form);
      (
        form.querySelector(
          failed === "code" ? "label:nth-of-type(2) input" : "input",
        ) as HTMLInputElement | null
      )?.focus();
    };
    render();
  });
}

export function fatal(message: string) {
  const root = document.createElement("div");
  root.className = "buzz-unlock";
  const { form, body } = card("Unable to start Buzz");
  body.append(paragraph(message, "buzz-unlock-lead"));
  root.append(form);
  document.body.append(root);
}
