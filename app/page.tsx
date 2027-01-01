import { cookies } from "next/headers";
import { phoneCookie, phoneId } from "@/lib/phones.mts";
import Digest from "@/components/digest";
import { passkeysEnabled } from "@/lib/browser-session.mts";
import { connection } from "next/server";

export default async function Home() {
  await connection();
  const phone = !!phoneId((await cookies()).get(phoneCookie)?.value);
  return <Digest paired={phone} passkeysEnabled={!phone && passkeysEnabled()} />;
}
