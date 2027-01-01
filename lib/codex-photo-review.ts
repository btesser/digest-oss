import { spawn } from "node:child_process";

export function photoReviewProvider() {
  if (process.env.DIGEST_CODEX_PHOTO_REVIEW === "1") return "codex_cli";
  return process.env.OPENAI_API_KEY ? "api" : null;
}

export class CodexPhotoReviewError extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

let busy = false;
export async function requestCodexPhotoReview(payload: {
  instructions: string;
  schema: unknown;
  input: unknown;
}) {
  if (busy) throw new CodexPhotoReviewError(429, "A review is already in progress.");
  busy = true;
  try {
    return await new Promise((resolve, reject) => {
      const child = spawn("python3", ["scripts/review.py"], {
        env: {
          NODE_ENV: process.env.NODE_ENV,
          PATH: process.env.PATH,
          HOME: process.env.HOME,
          LANG: process.env.LANG,
        },
        stdio: ["pipe", "pipe", "ignore"],
        timeout: 83000,
      });
      const fail = () =>
        reject(
          new CodexPhotoReviewError(
            503,
            "Check Python and your Codex CLI sign-in. You can still save this entry.",
          ),
        );
      let output = "";
      child.once("error", fail);
      child.stdin.on("error", fail);
      child.stdout.setEncoding("utf8").on("data", (chunk) => {
        output += chunk;
        if (output.length > 1_000_000) child.kill();
      });
      child.on("close", (code) => {
        if (code !== 0) return fail();
        try {
          resolve(JSON.parse(output));
        } catch {
          fail();
        }
      });
      child.stdin.end(JSON.stringify(payload));
    });
  } finally {
    busy = false;
  }
}
