"use client";

import { useEffect, useState } from "react";
import { Smartphone, QrCode } from "lucide-react";
import { clientApi } from "@/lib/client-api";

type Devices = {
  enabled: boolean;
  current?: string;
  devices: {
    id: string;
    platform: string;
    paired_at: number;
    expires_at: number;
  }[];
};
type Invitation = { link: string; expires: number };

async function qrPath(link: string) {
  const { QRCodeWriter, BarcodeFormat } = await import("@zxing/library");
  const matrix = new QRCodeWriter().encode(link, BarcodeFormat.QR_CODE, 0, 0, new Map());
  const size = matrix.getWidth();
  let path = "";
  for (let y = 0; y < size; y++)
    for (let x = 0; x < size; x++) if (matrix.get(x, y)) path += `M${x} ${y}h1v1h-1Z`;
  return { path, size };
}

const endpoint = "/api/phones";
export function PairedPhones() {
  const [state, setState] = useState<Devices>();
  const [invite, setInvite] = useState<Invitation>();
  const [qr, setQR] = useState<Awaited<ReturnType<typeof qrPath>>>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [confirm, setConfirm] = useState("");

  useEffect(() => {
    const controller = new AbortController();
    const refresh = () =>
      clientApi<Devices>(endpoint, { signal: controller.signal })
        .then((next) => {
          if (invite && next.devices.some((d) => !state?.devices.some((old) => old.id === d.id)))
            setInvite(undefined);
          setState(next);
        })
        .catch(() => {
          if (!controller.signal.aborted)
            setError("Couldn’t check paired phones. Reopen Connections to retry.");
        });
    void refresh();
    if (!invite) return () => controller.abort();
    const timer = setTimeout(() => setInvite(undefined), invite.expires - Date.now());
    const poll = setInterval(refresh, 3000);
    return () => {
      controller.abort();
      clearTimeout(timer);
      clearInterval(poll);
    };
  }, [invite]);

  async function change(action: "create" | "cancel" | "revoke", id?: string) {
    setBusy(true);
    setError("");
    setCopied(false);
    try {
      if (action === "create") {
        const data = await clientApi<Invitation>(endpoint, { method: "POST" });
        setQR(undefined);
        setInvite(data);
        setQR(await qrPath(data.link));
      } else {
        await clientApi(endpoint, {
          method: "DELETE",
          body: JSON.stringify(
            action === "cancel" ? { code: invite?.link.split("#digest-pair=")[1] } : { id },
          ),
        });
        if (id && id === state?.current) return location.reload();
        if (action === "cancel") setInvite(undefined);
        setConfirm("");
        setState(await clientApi<Devices>(endpoint));
      }
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="card connection phone-pair">
      <span className="icon-tile sage">
        <Smartphone size={23} />
      </span>
      <h2>{state?.current ? "This phone" : "Paired phones"}</h2>
      {state &&
        !state.current &&
        (state.enabled ? (
          <p>Connect the Digest app to this journal. Only scan a code on your own devices.</p>
        ) : (
          <p>
            For phone access, set up private HTTPS on the server. Run <code>npm run phone</code> in the
            Digest folder for instructions, then restart and open the HTTPS address.
          </p>
        ))}
      {invite ? (
        <div>
          {qr && (
            <svg
              role="img"
              aria-label="One-use pairing code"
              viewBox={`0 0 ${qr.size} ${qr.size}`}
              shapeRendering="crispEdges"
            >
              <path d={qr.path} />
            </svg>
          )}
          <p>
            Scan in Digest by {new Date(invite.expires).toLocaleTimeString()}. Anyone with this code can
            access your journal.
          </p>
          <button
            className="btn primary"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(invite.link);
                setCopied(true);
              } catch {
                setError("Clipboard unavailable. Scan the code instead.");
              }
            }}
          >
            {copied ? "Link copied" : "Copy pairing link"}
          </button>
          <button className="btn secondary" disabled={busy} onClick={() => change("cancel")}>
            Cancel
          </button>
        </div>
      ) : (
        state?.enabled &&
        !state.current && (
          <button className="btn primary" disabled={busy} onClick={() => change("create")}>
            <QrCode size={17} />
            Pair a phone
          </button>
        )
      )}
      {state?.devices.map((d) => (
        <div className="phone-row" key={d.id}>
          <strong>{d.platform}</strong>
          <small>
            Paired {new Date(d.paired_at).toLocaleString()} · Expires{" "}
            {new Date(d.expires_at).toLocaleDateString()}
          </small>
          {confirm === d.id ? (
            <>
              <button className="btn primary" disabled={busy} onClick={() => change("revoke", d.id)}>
                Confirm disconnect
              </button>
              <button className="btn secondary" onClick={() => setConfirm("")}>
                Cancel
              </button>
            </>
          ) : (
            <button className="btn secondary" onClick={() => setConfirm(d.id)}>
              Disconnect
            </button>
          )}
        </div>
      ))}
      {error && <p role="alert">{error}</p>}
    </section>
  );
}
