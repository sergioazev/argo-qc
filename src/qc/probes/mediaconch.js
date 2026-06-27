import { execFile } from "node:child_process";
import { mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

export function runMediaConch(filePath, policyPath) {
  return new Promise((resolve, reject) => {
    const args = ["--Mediaconch", "--Format=json"];
    if (policyPath) args.push("--Policy", policyPath);
    args.push(filePath);
    const mediaConchHome = path.join(tmpdir(), "argo-qc-mediaconch-home");
    mkdirSync(mediaConchHome, { recursive: true });

    execFile(
      "mediaconch",
      args,
      { env: { ...process.env, HOME: mediaConchHome }, maxBuffer: 1024 * 1024 * 50 },
      (err, stdout, stderr) => {
        if (err) return reject(new Error(stderr || err.message));
        try { resolve(JSON.parse(stdout)); }
        catch { reject(new Error("MediaConch retornou JSON inválido")); }
      }
    );
  });
}
