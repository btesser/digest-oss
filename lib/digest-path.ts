const basePath = process.env.NEXT_PUBLIC_DIGEST_BASE_PATH ?? "";

export function digestPath(path: string): string {
  return basePath + path;
}
