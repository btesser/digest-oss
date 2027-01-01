import { cookies } from "next/headers";
import { digestPath } from "@/lib/digest-path";
import {
  forgetPhone,
  pairingOrigin,
  phoneCookie,
  phoneId,
  phones,
  startPairing,
  cancelPairing,
} from "@/lib/phones.mts";
import { fail, guardOrigin, json, owner } from "@/lib/server";

async function currentPhone() {
  await owner();
  return phoneId((await cookies()).get(phoneCookie)?.value);
}

export async function GET() {
  try {
    const current = await currentPhone();
    return json({
      enabled: !!pairingOrigin(),
      current,
      devices: phones().filter((d) => !current || d.id === current),
    });
  } catch (error) {
    return fail(error);
  }
}

export async function POST(request: Request) {
  try {
    guardOrigin(request);
    const origin = pairingOrigin();
    if ((await currentPhone()) || !origin)
      return json({ error: "Pair from your signed-in browser over HTTPS." }, 403);
    const { token, expires } = startPairing();
    return json({
      link: origin + digestPath("/") + "#digest-pair=" + token,
      expires,
    });
  } catch (error) {
    return fail(error);
  }
}

export async function DELETE(request: Request) {
  try {
    guardOrigin(request);
    const current = await currentPhone();
    const { id, code } = await request.json();
    if (typeof code === "string" && !current) cancelPairing(code);
    else if (typeof id === "string" && (!current || current === id)) forgetPhone(id);
    else return json({ error: "Choose a paired phone." }, 403);
    return json({ disconnected: true });
  } catch (error) {
    return fail(error);
  }
}
