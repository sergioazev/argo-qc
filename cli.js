#!/usr/bin/env node
// ARGO QC — CLI
// Ponto de entrada para uso sem Electron (listagem de perfis, futuramente QC via terminal).

import { listProfiles } from './src/qc/presets/qcProfiles.js';

const args = process.argv.slice(2);
const cmd  = args[0];

if (!cmd || cmd === '--help' || cmd === '-h') {
  console.log(`
ARGO QC — CLI

Uso:
  node cli.js --list-templates          Lista todos os perfis QC disponíveis
  node cli.js --help                    Exibe esta ajuda

Perfis disponíveis: streaming, broadcast_pal, broadcast_ntsc, youtube,
                    cinema, cinemateca_cinema, cinemateca_tv
`);
  process.exit(0);
}

if (cmd === '--list-templates' || cmd === '--list-profiles') {
  const profiles = listProfiles();
  console.log('\nPerfis QC disponíveis:\n');
  const pad = Math.max(...profiles.map(p => p.key.length));
  for (const p of profiles) {
    const star = p.cinemateca ? ' ★' : '  ';
    console.log(`  ${p.key.padEnd(pad)}  ${star}  ${p.shortName.padEnd(18)}  ${p.name}`);
  }
  console.log('\n  ★ = perfil Cinemateca Brasileira (Depósito Legal)\n');
  process.exit(0);
}

console.error(`Comando desconhecido: "${cmd}"\nUse node cli.js --help para ver as opções.`);
process.exit(1);
