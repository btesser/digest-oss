"use client";
import { useRef, useState } from "react";
import { ScanBarcode } from "lucide-react";
import "./barcode.css";

async function readCode(file: File) {
  const {
    BarcodeFormat,
    BinaryBitmap,
    DecodeHintType,
    HybridBinarizer,
    MultiFormatReader,
    RGBLuminanceSource,
  } = await import("@zxing/library");
  const image = await createImageBitmap(file);
  try {
    const size = Math.min(1, 2000 / Math.max(image.width, image.height));
    const canvas = document.createElement("canvas");
    const w = (canvas.width = Math.round(image.width * size)),
      h = (canvas.height = Math.round(image.height * size));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error();
    ctx.drawImage(image, 0, 0, w, h);
    const pixels = ctx.getImageData(0, 0, w, h).data;
    const light = new Uint8ClampedArray(w * h);
    for (let i = 0; i < light.length; i++)
      light[i] = (pixels[i * 4] + 2 * pixels[i * 4 + 1] + pixels[i * 4 + 2]) >> 2;
    const reader = new MultiFormatReader();
    const hints = new Map();
    hints.set(DecodeHintType.POSSIBLE_FORMATS, [
      BarcodeFormat.EAN_13,
      BarcodeFormat.EAN_8,
      BarcodeFormat.UPC_A,
      BarcodeFormat.UPC_E,
    ]);
    hints.set(DecodeHintType.TRY_HARDER, true);
    const result = reader.decode(
      new BinaryBitmap(new HybridBinarizer(new RGBLuminanceSource(light, w, h))),
      hints,
    );
    return result.getText();
  } finally {
    image.close();
  }
}
export function Barcode({ onRead }: { onRead: (code: string) => void }) {
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false),
    [error, setError] = useState("");
  async function scan(file: File) {
    setBusy(true);
    setError("");
    try {
      onRead(await readCode(file));
    } catch {
      setError("Couldn’t read the barcode. Center the bars horizontally or enter the digits.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="barcode-picker">
      <input
        hidden
        ref={input}
        type="file"
        accept="image/*"
        capture="environment"
        aria-label="Barcode photo"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void scan(file);
        }}
      />
      <button type="button" disabled={busy} onClick={() => input.current?.click()}>
        <ScanBarcode size={17} />
        {busy ? "Reading…" : "Scan barcode"}
      </button>
      <small role="status">{error || "UPC or EAN · Reads photos on this device"}</small>
    </div>
  );
}
