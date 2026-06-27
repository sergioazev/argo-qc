export function normalizeMediaInfo(raw = {}) {
  const tracks = raw?.media?.track || [];
  const general = tracks.find(t => t["@type"] === "General") || {};
  const video = tracks.find(t => t["@type"] === "Video") || {};
  const audioTracks = tracks.filter(t => t["@type"] === "Audio");
  const timecode = tracks.find(t => t["@type"] === "TimeCode") || {};

  return {
    source: "mediainfo",
    format: {
      format: general.Format || null,
      fileSize: Number(general.FileSize || 0) || null,
      duration: Number(general.Duration || 0) || null,
      overallBitRate: Number(general.OverallBitRate || 0) || null
    },
    video: {
      codec: video.Format || null,
      codecProfile: video.Format_Profile || null,
      codecCommercialName: video.Format_Commercial_IfAny || null,
      codecID: video.CodecID || null,
      width: Number(video.Width || 0) || null,
      height: Number(video.Height || 0) || null,
      frameRate: Number(video.FrameRate || 0) || null,
      scanType: video.ScanType || null,
      scanOrder: video.ScanOrder || null,
      bitDepth: Number(video.BitDepth || 0) || null,
      chromaSubsampling: video.ChromaSubsampling || null,
      colorSpace: video.ColorSpace || null,
      colorPrimaries: video.colour_primaries || video.ColorPrimaries || null,
      transferCharacteristics: video.transfer_characteristics || null,
      matrixCoefficients: video.matrix_coefficients || null,
      hdrFormat: video.HDR_Format || null,
      writingLibrary: video.Encoded_Library || null
    },
    audio: audioTracks.map((a, index) => ({
      index,
      codec: a.Format || null,
      channels: Number(a.Channels || 0) || null,
      channelLayout: a.ChannelLayout || null,
      sampleRate: Number(a.SamplingRate || 0) || null,
      bitDepth: Number(a.BitDepth || 0) || null,
      language: a.Language || null
    })),
    timecode: {
      start: timecode.TimeCode_FirstFrame || general.TimeCode_FirstFrame || null,
      dropFrame: timecode.TimeCode_DropFrame || null
    }
  };
}
