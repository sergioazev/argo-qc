// Smoke-test CLI sem Electron.
// Roda unifyTechnicalMetadata diretamente e imprime summary + tools + markers.
// Uso:
//   node smoke.js /caminho/arquivo.mov
//   node smoke.js /caminho/arquivo.mov netflix_hd_progressive
//
// Ferramentas externas (mediainfo, mediaconch, movmetaedit, bwfmetaedit) que
// estiverem ausentes aparecem como tools.X = "error" — o ffprobe sozinho já
// é suficiente para validar a integração.

import { unifyTechnicalMetadata } from "./src/qc/core/unifyTechnicalMetadata.js";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));

const filePath = process.argv[2];
const preset = process.argv[3] || null;

if (!filePath) {
  console.error("Uso: node smoke.js /caminho/arquivo.mov [preset]");
  console.error("Presets: netflix_hd_progressive | netflix_hd_interlaced | netflix_sd_pal_progressive | netflix_sd_pal_interlaced | netflix_uhd_4k_progressive");
  process.exit(1);
}

const policiesRoot = path.join(__dirname, "policies");

const result = await unifyTechnicalMetadata({ filePath, preset, policiesRoot });

console.log("\n=== SUMMARY ===");
console.log(JSON.stringify(result.summary, null, 2));

console.log("\n=== TOOLS ===");
console.log(result.tools);

console.log("\n=== MARKERS ===");
if (!result.markers.length) console.log("(sem markers)");
else console.log(JSON.stringify(result.markers, null, 2));

console.log("\n=== ERRORS ===");
if (!result.errors.length) console.log("(sem erros)");
else console.log(result.errors);

console.log("\n=== STATUS FINAL ===");
console.log(result.status);
