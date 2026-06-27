export function normalizeFFProbe(raw = {}, filePath = "") {
  const video = raw.streams?.find(s => s.codec_type === "video") || {};
  const audio = raw.streams?.filter(s => s.codec_type === "audio") || [];
  const duration = Number(raw.format?.duration || video.duration || 0);

  return {
    source: "ffprobe",
    file: {
      path: filePath,
      name: raw.format?.filename?.split(/[\\/]/).pop() || filePath.split(/[\\/]/).pop()
    },
    format: {
      filename: raw.format?.filename,
      formatName: raw.format?.format_name,
      duration,
      size: Number(raw.format?.size || 0),
      bitRate: Number(raw.format?.bit_rate || 0),
      tags: raw.format?.tags || {}
    },
    video: {
      codec: video.codec_name || null,
      codecLongName: video.codec_long_name || null,
      profile: video.profile || null,
      width: video.width || null,
      height: video.height || null,
      pixFmt: video.pix_fmt || null,
      frameRate: parseRate(video.avg_frame_rate || video.r_frame_rate),
      timeBase: video.time_base || null,
      fieldOrder: video.field_order || null,
      startTime: Number(video.start_time || 0),
      nbFrames: video.nb_frames ? Number(video.nb_frames) : null,
      tags: video.tags || {}
    },
    audio: audio.map((a, index) => ({
      index,
      codec: a.codec_name || null,
      sampleRate: Number(a.sample_rate || 0),
      channels: a.channels || null,
      channelLayout: a.channel_layout || null,
      bitDepth: Number(a.bits_per_sample || a.bits_per_raw_sample || 0) || null,
      tags: a.tags || {}
    }))
  };
}

function parseRate(rate) {
  if (!rate || rate === "0/0") return null;
  if (!rate.includes("/")) return Number(rate);
  const [a, b] = rate.split("/").map(Number);
  return b ? +(a / b).toFixed(3) : null;
}
