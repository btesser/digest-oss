import { digestPath } from "@/lib/digest-path";
export async function clientApi<T = Record<string, unknown>>(
  path: string,
  options?: RequestInit,
): Promise<T> {
  const r = await fetch(digestPath(path), {
    ...options,
    headers: {
      ...(options?.body instanceof FormData ? {} : { "Content-Type": "application/json" }),
      ...options?.headers,
    },
    cache: "no-store",
  });
  const d = (await r.json()) as T & { error?: string };
  if (!r.ok) throw new Error(d.error || "Please retry.");
  return d;
}
