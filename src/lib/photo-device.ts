type PhotoDevice = {
  userAgent: string;
  platform: string;
  maxTouchPoints: number;
  userAgentData?: { mobile: boolean };
};

/** Device-based, not viewport-based: resizing a PC window keeps its existing path. */
export function usesMobilePhotoExport(device: PhotoDevice | null = typeof navigator === "undefined" ? null : navigator): boolean {
  if (!device) return false;
  return /Android|iPhone|iPad|iPod/i.test(device.userAgent)
    || device.userAgentData?.mobile === true
    || (device.platform === "MacIntel" && device.maxTouchPoints > 1);
}
