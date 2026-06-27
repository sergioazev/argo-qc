import { cachedFFProbe } from "./_ffprobeCache.js";
import { runMediaInfo } from "../probes/mediainfo.js";
import { runMediaConch } from "../probes/mediaconch.js";
import { runMovMetaEdit } from "../probes/movmetaedit.js";
import { runBWFMetaEdit } from "../probes/bwfmetaedit.js";

import { normalizeFFProbe } from "../normalize/normalizeFFProbe.js";
import { normalizeMediaInfo } from "../normalize/normalizeMediaInfo.js";
import { normalizeMediaConch } from "../normalize/normalizeMediaConch.js";
import { parseMovMetaEdit } from "../normalize/parseMovMetaEdit.js";
import { parseBWFMetaEdit } from "../normalize/parseBWFMetaEdit.js";

import {
  ffprobeToMarkers,
  mediaInfoToMarkers,
  movMetaToMarkers,
  bwfMetaToMarkers,
  mediaConchToMarkers
} from "../markers/technicalMarkers.js";
import { mergeMarkers } from "../markers/mergeMarkers.js";
import { selectMediaConchPolicy } from "../policies/selectMediaConchPolicy.js";

export async function unifyTechnicalMetadata({
  filePath,
  preset = null,
  mediaConchPolicyPath = null,
  policiesRoot = "policies",
  options = {}
}) {
  const errors = [];
  const lower = (filePath || "").toLowerCase();

  const result = {
    file: { path: filePath, extension: lower.split(".").pop() },
    preset,
    format: {},
    video: {},
    audio: [],
    quicktime: null,
    bwf: null,
    compliance: null,
    raw: {},
    tools: {},
    markers: [],
    errors
  };

  // ffprobe
  try {
    const raw = await cachedFFProbe(filePath); // OPT-4: reutiliza probe já feita em runHeavyQC
    const data = normalizeFFProbe(raw, filePath);
    result.raw.ffprobe = raw;
    result.tools.ffprobe = "ok";
    Object.assign(result.file, data.file);
    result.format = { ...result.format, ...data.format };
    result.video = { ...result.video, ...data.video };
    result.audio = data.audio || [];
    result.markers.push(...ffprobeToMarkers(data));
  } catch (err) {
    result.tools.ffprobe = "error";
    errors.push({ tool: "ffprobe", message: err.message });
  }

  // MediaInfo
  try {
    const raw = await runMediaInfo(filePath);
    const data = normalizeMediaInfo(raw);
    result.raw.mediainfo = raw;
    result.tools.mediainfo = "ok";
    result.format = preferDefined(result.format, data.format);
    result.video = preferDefined(result.video, data.video);
    result.audio = mergeAudio(result.audio, data.audio);
    result.timecode = data.timecode;
    result.markers.push(...mediaInfoToMarkers(data));
  } catch (err) {
    result.tools.mediainfo = "error";
    errors.push({ tool: "mediainfo", message: err.message });
  }

  // MOV MetaEdit (.mov / .mp4)
  if (lower.endsWith(".mov") || lower.endsWith(".mp4")) {
    try {
      const raw = await runMovMetaEdit(filePath);
      const data = parseMovMetaEdit(raw);
      result.raw.movmetaedit = raw;
      result.tools.movmetaedit = "ok";
      result.quicktime = data;
      result.markers.push(...movMetaToMarkers(data));
    } catch (err) {
      result.tools.movmetaedit = "error";
      errors.push({ tool: "movmetaedit", message: err.message });
    }
  } else {
    result.tools.movmetaedit = "skipped";
  }

  // BWF MetaEdit (.wav / .bwf)
  if (lower.endsWith(".wav") || lower.endsWith(".bwf")) {
    try {
      const raw = await runBWFMetaEdit(filePath);
      const data = parseBWFMetaEdit(raw);
      result.raw.bwfmetaedit = raw;
      result.tools.bwfmetaedit = "ok";
      result.bwf = data;
      result.markers.push(...bwfMetaToMarkers(data));
    } catch (err) {
      result.tools.bwfmetaedit = "error";
      errors.push({ tool: "bwfmetaedit", message: err.message });
    }
  } else {
    result.tools.bwfmetaedit = "skipped";
  }

  // MediaConch (com policy se houver; sem policy roda checks padrão da ferramenta)
  const policyPath = mediaConchPolicyPath || selectMediaConchPolicy({ preset, policiesRoot });

  if (options.runMediaConch !== false) {
    try {
      const raw = await runMediaConch(filePath, policyPath);
      const data = normalizeMediaConch(raw);
      result.raw.mediaconch = raw;
      result.tools.mediaconch = "ok";
      result.compliance = {
        tool: "mediaconch",
        policyPath,
        status: data.status,
        rules: data.rules,
        errors: data.errors
      };
      result.markers.push(...mediaConchToMarkers(data));
    } catch (err) {
      result.tools.mediaconch = "error";
      errors.push({ tool: "mediaconch", message: err.message });
    }
  } else {
    result.tools.mediaconch = "skipped";
    result.compliance = {
      tool: "mediaconch",
      status: "skipped",
      policyPath: null,
      rules: [],
      errors: []
    };
  }

  result.markers = mergeMarkers(result.markers);
  result.status = computeStatus(result.markers, errors);
  result.summary = buildSummary(result);
  return result;
}

function preferDefined(base = {}, extra = {}) {
  const out = { ...base };
  for (const [key, value] of Object.entries(extra || {})) {
    if (value !== null && value !== undefined && value !== "" && value !== 0) out[key] = value;
  }
  return out;
}

function mergeAudio(a = [], b = []) {
  const max = Math.max(a.length, b.length);
  return Array.from({ length: max }, (_, i) => preferDefined(a[i] || {}, b[i] || {}));
}

function computeStatus(markers, errors) {
  if (markers.some(m => m.severity === "fail")) return "FAIL";
  if (errors.length || markers.some(m => m.severity === "warning")) return "WARNING";
  return "PASS";
}

function buildSummary(result) {
  return {
    status: result.status,
    file: result.file.name || result.file.path,
    duration: result.format.duration || null,
    video: {
      codec: result.video.codec || result.video.codecCommercialName || null,
      profile: result.video.profile || result.video.codecProfile || null,
      resolution: result.video.width && result.video.height
        ? `${result.video.width}x${result.video.height}`
        : null,
      frameRate: result.video.frameRate || null,
      bitDepth: result.video.bitDepth || null,
      colorPrimaries: result.video.colorPrimaries || null
    },
    audioTracks: result.audio.length,
    markers: {
      total: result.markers.length,
      fail: result.markers.filter(m => m.severity === "fail").length,
      warning: result.markers.filter(m => m.severity === "warning").length
    },
    tools: result.tools
  };
}
