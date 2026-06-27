import { execFile } from "node:child_process";

export function runBWFMetaEdit(filePath) {
  return new Promise((resolve, reject) => {
    execFile(
      "bwfmetaedit",
      ["--out-core", filePath],
      { maxBuffer: 1024 * 1024 * 20 },
      (err, stdout, stderr) => {
        if (err) return reject(new Error(stderr || err.message));
        resolve(stdout);
      }
    );
  });
}
