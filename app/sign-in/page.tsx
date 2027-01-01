import { cookies } from "next/headers";
import { notFound } from "next/navigation";
import { connection } from "next/server";
import { browserCookieName, passkeysEnabled, sessionAuthorized } from "@/lib/browser-session.mts";
import { hasPasskeys } from "@/lib/passkeys.mts";
import { SignIn } from "./sign-in";
import "./sign-in.css";

export default async function SignInPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>;
}) {
  await connection();
  if (!passkeysEnabled()) notFound();
  const session = (await cookies()).get(browserCookieName("session"))?.value;
  const signedIn = sessionAuthorized(session);
  const { next } = await searchParams;
  const destination =
    typeof next === "string" && next.startsWith("/") && !next.startsWith("//") && !next.includes("\\")
      ? next
      : "/";
  return <SignIn signedIn={signedIn} firstPasskey={!hasPasskeys()} destination={destination} />;
}
