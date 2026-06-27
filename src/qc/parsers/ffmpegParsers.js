// ═══════════════════════════════════════════════════════════════════
//  ARGO QC — Parsers de saída ffmpeg/ffprobe (Onda U-1-B)
//
//  Funções puras (sem I/O, sem deps) que convertem stdout textual de
//  comandos ffmpeg em estruturas JSON consumíveis pelo engine de QC.
//
//  Carregadas pelos checks de QC via:
//    import { parseFR, fmtDur, mk, parseLoudness, ... }
//      from "../parsers/ffmpegParsers.js";
//
//  IMPORTANTE: ao adicionar/alterar parsers, conferir contra saídas
//  REAIS do ffmpeg via skill `ffmpeg-qc-commands` e atualizar fixtures
//  de regression em `argo-qc/test/fixtures/` (a serem criadas em U-1-C).
//
//  Migrado em 2026-04-30 (Onda U-1-B) a partir de
//  _archive_qc_app_install/files/core/parsers.js (CommonJS → ESM).
//  Corpos das funções preservados byte-a-byte.
// ═══════════════════════════════════════════════════════════════════

// ─── Helpers genéricos ─────────────────────────────────────────────

// parseFR(s) — converte "24000/1001" ou "25" em float fps
export const parseFR  = s => { if (!s) return null; if (s.includes('/')) { const [n,d]=s.split('/'); return parseFloat(d)===0?0:parseFloat(n)/parseFloat(d); } return parseFloat(s)||null; };

// fmtDur(s) — formata segundos em "HH:MM:SS.sss"
export const fmtDur   = s => { if (!s||isNaN(s)) return 'N/A'; const h=Math.floor(s/3600),m=Math.floor(s%3600/60),sec=s%60; return `${String(h).padStart(2,'0')}:${String(m).padStart(2,'0')}:${sec.toFixed(3).padStart(6,'0')}`; };

// mk(...) — constrói objeto check padronizado
export const mk       = (id,cat,name,result,value,expected,detail,severity='normal') => ({id,cat,name,result,value,expected,detail,severity});

// ─── Parsers específicos por filtro ffmpeg ─────────────────────────

export function parseLoudness(s) {
  const g = re => { const m=s.match(re); return m?parseFloat(m[1]):null; };
  return { integrated:g(/Input Integrated:\s*([-\d.]+)/i), truePeak:g(/Input True Peak:\s*([-\d.]+)/i), lra:g(/Input LRA:\s*([-\d.]+)/i) };
}

export function parseBlack(s) {
  const r=[]; let m; const re=/black_start:([\d.]+)\s+black_end:([\d.]+)\s+black_duration:([\d.]+)/g;
  while((m=re.exec(s))!==null) r.push({start:parseFloat(m[1]),end:parseFloat(m[2]),dur:parseFloat(m[3])});
  return r;
}

export function parseFreeze(s) {
  const starts=[...s.matchAll(/freeze_start:\s*([\d.]+)/g)].map(m=>parseFloat(m[1]));
  const durs  =[...s.matchAll(/freeze_duration:\s*([\d.]+)/g)].map(m=>parseFloat(m[1]));
  return starts.map((st,i)=>({start:st,dur:durs[i]||0}));
}

export function parseIdet(s) {
  const all=[...s.matchAll(/Multi frame detection:\s*TFF:\s*(\d+)\s*BFF:\s*(\d+)\s*Progressive:\s*(\d+)/gi)];
  if(!all.length) return {type:'unknown',tff:0,bff:0,prog:0};
  const last=all[all.length-1];
  const tff=parseInt(last[1]),bff=parseInt(last[2]),prog=parseInt(last[3]),total=tff+bff+prog||1;
  return {type:(tff+bff)/total>0.3?(tff>=bff?'interlaced-TFF':'interlaced-BFF'):'progressive',tff,bff,prog};
}

export function parseAstats(s) {
  const channels=[]; const lines=s.split('\n'); let cur=null;
  for (const line of lines) {
    const cm=line.match(/Channel:\s*(\d+)\s*$/);
    if(cm){if(cur)channels.push(cur); cur={ch:parseInt(cm[1]),peak:null,rms:null,clip:0}; continue;}
    if(!cur) continue;
    const g=re=>{const m=line.match(re);return m?m[1]:null;};
    const pk=g(/Peak level dB:\s*([-\d.inf]+)/);
    const rm=g(/RMS level dB:\s*([-\d.inf]+)/);
    // ffmpeg 6.x uses "Peak count" (samples at digital max = clipping indicator)
    const cl=g(/Peak count:\s*(\d+)/)||g(/Number of clipping[s]?:\s*(\d+)/);
    if(pk) cur.peak=parseFloat(pk);
    if(rm) cur.rms=parseFloat(rm);
    if(cl) cur.clip=parseInt(cl);
  }
  if(cur) channels.push(cur);
  return channels;
}

export function parseSilence(s) {
  const starts=[...s.matchAll(/silence_start:\s*([\d.]+)/g)].map(m=>parseFloat(m[1]));
  const durs  =[...s.matchAll(/silence_duration:\s*([\d.]+)/g)].map(m=>parseFloat(m[1]));
  return starts.map((st,i)=>({start:st,dur:durs[i]||0}));
}

export function parseGOP(s) {
  const pts=[];
  s.split('\n').forEach(line=>{
    const cols=line.split(',');
    if(cols.length<2) return;
    if(cols[0].trim()!=='1') return;
    const t=parseFloat(cols[1]);
    if(!isNaN(t)&&t>=0) pts.push(t);
  });
  if(pts.length<2) return {avg:null,max:null,min:null,count:pts.length};
  const iv=[]; for(let i=1;i<pts.length;i++) iv.push(pts[i]-pts[i-1]);
  const avg=iv.reduce((a,b)=>a+b,0)/iv.length;
  return {avg,max:Math.max(...iv),min:Math.min(...iv),count:pts.length};
}

export function parseStutter(s) { return (s.match(/drop pts:/g)||[]).length; }

export function parseBRNG(s) {
  const vals=[...s.matchAll(/lavfi\.signalstats\.BRNG=([\d.]+)/g)].map(m=>parseFloat(m[1])*100);
  if(!vals.length) return null;
  return {avg:vals.reduce((a,b)=>a+b,0)/vals.length,max:Math.max(...vals),frames:vals.length};
}

export function parseContainerErrors(s) {
  return s.split('\n').filter(l=>/non.monoton|DTS.*out.of.order|invalid|corrupt|error while decoding|missing picture/i.test(l));
}
