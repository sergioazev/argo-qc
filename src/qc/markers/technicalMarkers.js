import { createMarker } from "./markerTypes.js";

export function ffprobeToMarkers(data) {
  const markers = [];
  if (!data.video?.codec) {
    markers.push(createMarker({
      type: "video",
      subtype: "missing_video_stream",
      severity: "fail",
      message: "Nenhum stream de vídeo detectado",
      source: "ffprobe"
    }));
  }
  if (!data.audio?.length) {
    markers.push(createMarker({
      type: "audio",
      subtype: "missing_audio_stream",
      severity: "warning",
      message: "Nenhum stream de áudio detectado",
      source: "ffprobe"
    }));
  }
  return markers;
}

export function mediaInfoToMarkers(data) {
  const markers = [];
  if (!data.video?.bitDepth) {
    markers.push(createMarker({
      type: "video",
      subtype: "missing_bit_depth",
      severity: "warning",
      message: "Bit depth não identificado pelo MediaInfo",
      source: "mediainfo"
    }));
  }
  if (!data.video?.colorPrimaries || !data.video?.transferCharacteristics || !data.video?.matrixCoefficients) {
    markers.push(createMarker({
      type: "video",
      subtype: "incomplete_color_metadata",
      severity: "warning",
      message: "Metadados de cor incompletos no MediaInfo",
      source: "mediainfo"
    }));
  }
  return markers;
}

export function movMetaToMarkers(parsed) {
  const markers = [];
  if (!parsed?.hasTimecode) {
    markers.push(createMarker({
      type: "container",
      subtype: "missing_quicktime_timecode",
      severity: "fail",
      message: "QuickTime sem timecode detectável pelo MOV MetaEdit",
      source: "movmetaedit"
    }));
  }
  if (!parsed?.color?.primaries || !parsed?.color?.transfer || !parsed?.color?.matrix) {
    markers.push(createMarker({
      type: "container",
      subtype: "incomplete_quicktime_color_metadata",
      severity: "warning",
      message: "Metadados de cor QuickTime incompletos",
      source: "movmetaedit"
    }));
  }
  return markers;
}

export function bwfMetaToMarkers(parsed) {
  const markers = [];
  if (!parsed?.hasTimeReference) {
    markers.push(createMarker({
      type: "audio",
      subtype: "missing_bwf_time_reference",
      severity: "fail",
      message: "BWF/WAV sem TimeReference",
      source: "bwfmetaedit"
    }));
  }
  if (!parsed?.codingHistory) {
    markers.push(createMarker({
      type: "audio",
      subtype: "missing_coding_history",
      severity: "warning",
      message: "BWF/WAV sem CodingHistory",
      source: "bwfmetaedit"
    }));
  }
  return markers;
}

export function mediaConchToMarkers(result) {
  if (!result || result.skipped) return [];
  return (result.errors || []).map(rule => createMarker({
    type: "container",
    subtype: slug(rule.name || "mediaconch_rule"),
    severity: "fail",
    message: rule.message || rule.name || "Falha MediaConch",
    source: "mediaconch"
  }));
}

function slug(s) {
  return String(s).toLowerCase().replace(/[^a-z0-9]+/g, "_").replace(/^_|_$/g, "");
}
