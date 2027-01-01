import {
  generateAuthenticationOptions,
  generateRegistrationOptions,
  verifyAuthenticationResponse,
  verifyRegistrationResponse,
  type AuthenticationResponseJSON,
  type RegistrationResponseJSON,
} from "@simplewebauthn/server";
import { NextRequest, NextResponse } from "next/server";
import {
  browserCookieName,
  issueBrowserSession,
  passkeyOrigin,
  passkeysEnabled,
  revokeBrowserSession,
  sessionAuthorized,
  sessionMaxAge,
} from "@/lib/browser-session.mts";
import { digestPath } from "@/lib/digest-path";
import {
  challengeMaxAge,
  consumeChallenge,
  credentialIds,
  findPasskey,
  hasPasskeys,
  ownerHandle,
  savePasskey,
  storeChallenge,
  updatePasskeyCounter,
} from "@/lib/passkeys.mts";
import { enrollmentPasswordValid } from "@/lib/vps-auth.mts";

function json(body: object, status = 200) {
  return NextResponse.json(body, { status, headers: { "Cache-Control": "private, no-store" } });
}

function cookie(response: NextResponse, kind: "session" | "challenge", value: string, maxAge: number) {
  response.cookies.set(browserCookieName(kind), value, {
    maxAge,
    httpOnly: true,
    secure: passkeyOrigin().startsWith("https:"),
    sameSite: kind === "session" ? "lax" : "strict",
    path: digestPath("/").replace(/\/$/, "") || "/",
  });
  return response;
}

export async function POST(request: NextRequest) {
  const ownerId = process.env.DIGEST_OWNER_ID;
  if (!passkeysEnabled() || !ownerId) return json({ error: "Passkey sign-in is unavailable." }, 404);
  const origin = passkeyOrigin();
  if (
    request.headers.get("origin") !== origin ||
    request.headers.get("content-type")?.split(";")[0] !== "application/json"
  ) {
    return json({ error: "Open Digest to sign in or manage passkeys." }, 403);
  }
  const maxRequestSize = 64_000;
  if (Number(request.headers.get("content-length")) > maxRequestSize) {
    return json({ error: "The request is too large." }, 413);
  }

  const rpID = new URL(origin).hostname;
  const session = request.cookies.get(browserCookieName("session"))?.value;
  const challengeToken = request.cookies.get(browserCookieName("challenge"))?.value;
  let body: { action?: unknown; password?: unknown; credential?: unknown };
  try {
    const raw = await request.text();
    if (raw.length > maxRequestSize) return json({ error: "The request is too large." }, 413);
    body = JSON.parse(raw);
    if (!body || typeof body !== "object") throw new Error("Invalid request");
  } catch {
    return json({ error: "The sign-in request could not be read." }, 400);
  }

  switch (body.action) {
    case "register-options": {
      const signedIn = sessionAuthorized(session);
      if (
        !signedIn &&
        (hasPasskeys() || typeof body.password !== "string" || !enrollmentPasswordValid(body.password))
      ) {
        return json({ error: "Check your existing Digest password or sign in with a passkey." }, 401);
      }
      const options = await generateRegistrationOptions({
        rpName: "Digest",
        rpID,
        userName: "digest",
        userDisplayName: "Digest owner",
        userID: ownerHandle(ownerId),
        attestationType: "none",
        authenticatorSelection: { residentKey: "required", userVerification: "required" },
        excludeCredentials: credentialIds(),
      });
      const token = storeChallenge(options.challenge, signedIn ? "register" : "bootstrap", challengeToken);
      return cookie(json(options), "challenge", token, challengeMaxAge);
    }
    case "authenticate-options": {
      const options = await generateAuthenticationOptions({ rpID, userVerification: "required" });
      const token = storeChallenge(options.challenge, "authenticate", challengeToken);
      return cookie(json(options), "challenge", token, challengeMaxAge);
    }
    case "sign-out":
      revokeBrowserSession(session);
      consumeChallenge(challengeToken);
      return cookie(cookie(json({ ok: true }), "session", "", 0), "challenge", "", 0);
    case "register":
    case "authenticate":
      break;
    default:
      return json({ error: "Unknown passkey action." }, 400);
  }

  const ceremony = consumeChallenge(challengeToken);
  const reject = () =>
    cookie(
      json({ error: "Digest couldn’t verify this passkey. Please try again." }, 401),
      "challenge",
      "",
      0,
    );
  if (!ceremony || !body.credential || typeof body.credential !== "object") return reject();
  const verification = {
    expectedOrigin: origin,
    expectedRPID: rpID,
    expectedChallenge: ceremony.challenge,
    requireUserVerification: true,
  };

  if (body.action === "register") {
    if (
      ceremony.purpose !== "bootstrap" &&
      (ceremony.purpose !== "register" || !sessionAuthorized(session))
    )
      return reject();
    let result;
    try {
      result = await verifyRegistrationResponse({
        ...verification,
        response: body.credential as RegistrationResponseJSON,
      });
    } catch {
      return reject();
    }
    if (!result.verified || !result.registrationInfo) return reject();
    const { id, publicKey, counter } = result.registrationInfo.credential;
    if (ceremony.purpose === "register" && !sessionAuthorized(session)) return reject();
    if (!savePasskey(id, publicKey, counter, ceremony.purpose === "bootstrap")) return reject();
  } else {
    if (ceremony.purpose !== "authenticate") return reject();
    const response = body.credential as AuthenticationResponseJSON;
    if (typeof response.id !== "string") return reject();
    const credential = findPasskey(response.id);
    const userHandle = response.response?.userHandle;
    if (!credential || (userHandle && userHandle !== ownerHandle(ownerId).toString("base64url")))
      return reject();
    let result;
    try {
      result = await verifyAuthenticationResponse({ ...verification, response, credential });
    } catch {
      return reject();
    }
    if (
      !result.verified ||
      !updatePasskeyCounter(credential.id, credential.counter, result.authenticationInfo.newCounter)
    )
      return reject();
  }

  const token = issueBrowserSession(session);
  return cookie(cookie(json({ ok: true }), "session", token, sessionMaxAge), "challenge", "", 0);
}
