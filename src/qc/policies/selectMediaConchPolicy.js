import path from "node:path";

export function selectMediaConchPolicy({ preset, policiesRoot = "policies" }) {
  if (!preset) return null;
  const map = {
    netflix_hd_interlaced: "netflix/Netflix-Quicktime-HD-Interlaced.xml",
    netflix_hd_progressive: "netflix/Netflix-Quicktime-HD-Progressive.xml",
    netflix_sd_pal_interlaced: "netflix/Netflix-Quicktime-TV-SD-PAL-Interlaced.xml",
    netflix_sd_pal_progressive: "netflix/Netflix-Quicktime-SD-PAL-Progressive.xml",
    netflix_uhd_4k_progressive: "netflix/Netflix-Quicktime-UHD_4K-Progressive.xml"
  };
  return map[preset] ? path.join(policiesRoot, map[preset]) : null;
}
