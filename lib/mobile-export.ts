export function saveCSV(name: string, csv: string) {
  // Android WebView's download listener cannot resolve blob URLs.
  const bridge = (window as Window & { DigestCSV?: { postMessage(message: string): void } }).DigestCSV;
  if (bridge) {
    bridge.postMessage(JSON.stringify({ name, csv }));
    return;
  }
  const link = document.createElement("a");
  link.href = URL.createObjectURL(new Blob([csv], { type: "text/csv;charset=utf-8" }));
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
}
