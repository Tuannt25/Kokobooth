type CameraCapabilities = MediaTrackCapabilities & {
  focusMode?: string[];
  exposureMode?: string[];
  whiteBalanceMode?: string[];
};

// Optional device controls must never prevent a basic webcam from opening.
export async function optimizeCameraTrack(track: MediaStreamTrack): Promise<void> {
  if (typeof track.getCapabilities !== "function" || track.readyState !== "live") return;
  try {
    const capabilities = track.getCapabilities() as CameraCapabilities;
    const automatic: MediaTrackConstraintSet & Record<string, string> = {};
    for (const control of ["focusMode", "exposureMode", "whiteBalanceMode"] as const) {
      if (capabilities[control]?.includes("continuous")) automatic[control] = "continuous";
    }
    if (Object.keys(automatic).length) await track.applyConstraints({ advanced: [automatic] });
  } catch {
    // Drivers can advertise controls they cannot apply; keep their current mode.
  }
}
