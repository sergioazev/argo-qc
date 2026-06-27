import { execFile } from "node:child_process";

export function runMediaInfo(filePath) {
  return new Promise((resolve, reject) => {
    execFile(
      "mediainfo",
      ["--Output=JSON", filePath],
      { maxBuffer: 1024 * 1024 * 50 },
      (err, stdout, stderr) => {
        if (err) return reject(new Error(stderr || err.message));
        try { resolve(JSON.parse(stdout)); }
        catch { reject(new Error("MediaInfo retornou JSON inválido")); }
      }
    );
  });
}
