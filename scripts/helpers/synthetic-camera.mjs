// Keep the long capture flow independent of Chromium's fake-device service,
// which may end its track between repeated pause/resume tests.
export async function installSyntheticCamera(page) {
  await page.evaluateOnNewDocument(() => {
    const original = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
    navigator.mediaDevices.getUserMedia = async (constraints) => {
      if (!constraints?.video || constraints.audio) return original(constraints);
      const canvas = document.createElement("canvas");
      canvas.width = 1920; canvas.height = 1440;
      const context = canvas.getContext("2d");
      const stream = canvas.captureStream(30);
      const track = stream.getVideoTracks()[0];
      let stopped = false;
      track.addEventListener("ended", () => { stopped = true; }, { once: true });
      const paint = (now) => {
        if (stopped || track.readyState === "ended") return;
        context.fillStyle = "#abb8ca"; context.fillRect(0, 0, 1920, 1440);
        context.fillStyle = "#e5cbb9"; context.fillRect(0, 0, 640, 1440);
        context.fillStyle = "#465c52"; context.fillRect(1280, 0, 640, 1440);
        context.fillStyle = "#252f39";
        const x = 960 + Math.sin(now / 1300) * 450;
        const y = 720 + Math.cos(now / 1700) * 250;
        context.beginPath(); context.arc(x, y, 220, 0, Math.PI * 2); context.fill();
        requestAnimationFrame(paint);
      };
      paint(performance.now());
      return stream;
    };
  });
}
