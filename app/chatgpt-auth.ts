import { phoneCookie, phoneId } from "@/lib/phones.mts";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { browserCookieName, browserRequestAuthorized, passkeysEnabled } from "@/lib/browser-session.mts";

export async function getChatGPTUser() {
  const userId = process.env.DIGEST_OWNER_ID;
  const token = passkeysEnabled() ? (await cookies()).get(browserCookieName("session"))?.value : undefined;
  if (
    !userId ||
    (!phoneId((await cookies()).get(phoneCookie)?.value) &&
      !browserRequestAuthorized((await headers()).get("authorization"), token))
  )
    return null;
  return { userId, displayName: "Digest owner", email: "", fullName: null };
}

export async function requireChatGPTUser(returnTo: string) {
  const user = await getChatGPTUser();
  if (user) return user;
  redirect(chatGPTSignInPath(returnTo));
}

export function chatGPTSignInPath(returnTo: string) {
  return returnTo.startsWith("/") && !returnTo.startsWith("//") ? returnTo : "/";
}

export function chatGPTSignOutPath() {
  return "/";
}
