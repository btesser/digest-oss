"use client";

import {
  browserSupportsWebAuthn,
  startAuthentication,
  startRegistration,
  WebAuthnAbortService,
  type PublicKeyCredentialCreationOptionsJSON,
  type PublicKeyCredentialRequestOptionsJSON,
} from "@simplewebauthn/browser";
import { Fingerprint, Leaf } from "lucide-react";
import { useRef, useState } from "react";
import { clientApi } from "@/lib/client-api";
import { digestPath } from "@/lib/digest-path";

type PreparedPasskey = (
  | { action: "register"; optionsJSON: PublicKeyCredentialCreationOptionsJSON }
  | { action: "authenticate"; optionsJSON: PublicKeyCredentialRequestOptionsJSON }
) & { expiresAt: number };

async function passkeyRequest<T>(action: string, fields = {}) {
  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 12000);
  try {
    return await clientApi<T>("/api/passkeys", {
      method: "POST",
      body: JSON.stringify({ action, ...fields }),
      signal: controller.signal,
    });
  } catch (failure) {
    if (controller.signal.aborted) throw new Error("Digest took too long to respond. Please try again.");
    throw failure;
  } finally {
    window.clearTimeout(timeout);
  }
}

export function SignIn({
  signedIn,
  firstPasskey,
  destination,
}: {
  signedIn: boolean;
  firstPasskey: boolean;
  destination: string;
}) {
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState<"preparing" | "prompt" | "verifying" | "signing-out" | null>(null);
  const [prepared, setPrepared] = useState<PreparedPasskey | null>(null);
  const [error, setError] = useState("");
  const cancelPrompt = useRef<(() => void) | null>(null);
  const adding = signedIn || firstPasskey;

  async function prepare() {
    setError("");
    if (!browserSupportsWebAuthn()) {
      setError("This browser doesn’t support passkeys. Open Digest in a current browser to continue.");
      return;
    }
    setBusy("preparing");
    const expiresAt = Date.now() + 4 * 60 * 1000;
    try {
      if (adding) {
        const optionsJSON = await passkeyRequest<PublicKeyCredentialCreationOptionsJSON>(
          "register-options",
          signedIn ? {} : { password },
        );
        setPrepared({ action: "register", optionsJSON, expiresAt });
      } else {
        const optionsJSON =
          await passkeyRequest<PublicKeyCredentialRequestOptionsJSON>("authenticate-options");
        setPrepared({ action: "authenticate", optionsJSON, expiresAt });
      }
    } catch (failure) {
      setError(
        failure instanceof Error ? failure.message : "Couldn’t start passkey setup. Please try again.",
      );
    } finally {
      setBusy(null);
    }
  }

  async function openPrompt() {
    if (!prepared || busy) return;
    if (Date.now() >= prepared.expiresAt) {
      setPrepared(null);
      setError("This request expired. Select Continue to try again.");
      return;
    }
    setError("");
    setBusy("prompt");

    // Safari needs the WebAuthn call directly in the click, before any await.
    const deviceRequest =
      prepared.action === "register"
        ? startRegistration({ optionsJSON: prepared.optionsJSON })
        : startAuthentication({ optionsJSON: prepared.optionsJSON });
    let timeout: number | undefined;
    const interruption = new Promise<never>((_, reject) => {
      function stop(message: string) {
        reject(new Error(message));
        WebAuthnAbortService.cancelCeremony();
      }
      cancelPrompt.current = () => stop("Passkey prompt canceled. You can try again.");
      timeout = window.setTimeout(
        () => stop("The passkey prompt timed out. Try again in your browser."),
        60000,
      );
    });
    try {
      const credential = await Promise.race([deviceRequest, interruption]);
      cancelPrompt.current = null;
      window.clearTimeout(timeout);
      setBusy("verifying");
      await passkeyRequest(prepared.action, { credential });
      window.location.replace(digestPath(destination));
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : "Passkey sign-in failed. Please try again.");
      setPrepared(null);
      setBusy(null);
    } finally {
      window.clearTimeout(timeout);
      cancelPrompt.current = null;
    }
  }

  async function signOut() {
    setError("");
    setBusy("signing-out");
    try {
      await passkeyRequest("sign-out");
      window.location.replace(digestPath("/sign-in"));
    } catch {
      setError("Couldn’t sign out. Please try again.");
      setBusy(null);
    }
  }

  return (
    <main className="sign-in-shell">
      <section className="sign-in-card" aria-labelledby="sign-in-heading">
        <div className="brand">
          <span className="brandmark">
            <Leaf size={23} strokeWidth={1.6} aria-hidden="true" />
          </span>
          <span>
            digest<span className="brand-dot">.</span>
          </span>
        </div>
        <h1 id="sign-in-heading">
          {signedIn ? "Passkeys" : firstPasskey ? "Set up your passkey" : "Sign in to Digest"}
        </h1>
        <p>
          {prepared
            ? "Approve the passkey prompt from your device or password manager."
            : signedIn
              ? "Add a passkey from another device or password manager to keep a backup."
              : firstPasskey
                ? "Enter your existing Digest password to start setup."
                : "Use your device or password manager to unlock your private journal."}
        </p>
        {prepared ? (
          <>
            <button type="button" className="btn primary" disabled={!!busy} onClick={openPrompt}>
              <Fingerprint size={18} aria-hidden="true" />
              {busy === "prompt"
                ? "Waiting for your device…"
                : busy === "verifying"
                  ? "Verifying passkey…"
                  : adding
                    ? "Create passkey"
                    : "Sign in with passkey"}
            </button>
            {busy !== "verifying" && (
              <button
                type="button"
                className="btn secondary"
                onClick={() => {
                  if (cancelPrompt.current) cancelPrompt.current();
                  else setPrepared(null);
                }}
              >
                Cancel
              </button>
            )}
          </>
        ) : (
          <form
            method="post"
            onSubmit={(event) => {
              event.preventDefault();
              void prepare();
            }}
          >
            {firstPasskey && !signedIn && (
              <label>
                Existing Digest password
                <input
                  type="password"
                  autoComplete="current-password"
                  required
                  maxLength={1024}
                  value={password}
                  onChange={(event) => setPassword(event.target.value)}
                  disabled={!!busy}
                />
              </label>
            )}
            <button className="btn primary" disabled={!!busy}>
              {busy === "preparing" ? "Getting passkey ready…" : signedIn ? "Add a passkey" : "Continue"}
            </button>
          </form>
        )}
        {error && (
          <p className="sign-in-error" role="alert">
            {error}
          </p>
        )}
        {signedIn && (
          <div className="sign-in-actions">
            <a className="btn secondary" href={digestPath("/")}>
              Back to journal
            </a>
            <button type="button" className="btn secondary" disabled={!!busy} onClick={signOut}>
              Sign out
            </button>
          </div>
        )}
      </section>
    </main>
  );
}
