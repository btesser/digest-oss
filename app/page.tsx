import Digest from "@/components/digest";
import { passkeysEnabled } from "@/lib/browser-session.mts";
import { connection } from "next/server";

export default async function Home() {
  await connection();
  return <Digest passkeysEnabled={passkeysEnabled()} />;
}
