export const MONOCHROME_SETTINGS = {
  contrast: 1.18,
  brightness: 0.99,
  sharpness: 0.55,
  detailThreshold: 3,
  maxDetailBoost: 10,
} as const;

export const MONOCHROME_PREVIEW_FILTER = `grayscale(1) contrast(${MONOCHROME_SETTINGS.contrast}) brightness(${MONOCHROME_SETTINGS.brightness})`;

export const CAMERA_VIDEO_CONSTRAINTS: MediaTrackConstraints & { resizeMode?: ConstrainDOMString } = {
  facingMode: "user",
  width: { ideal: 1920 },
  height: { ideal: 1440 },
  frameRate: { ideal: 30 },
  resizeMode: { ideal: "none" },
};

export function getCaptureGeometry(sourceWidth: number, sourceHeight: number, maxWidth: number, maxHeight: number) {
  if (sourceWidth <= 0 || sourceHeight <= 0 || maxWidth <= 0 || maxHeight <= 0) throw new Error("Camera chưa có kích thước ảnh hợp lệ.");
  const ratio = maxWidth / maxHeight;
  const cropWidth = sourceWidth / sourceHeight > ratio ? sourceHeight * ratio : sourceWidth;
  const cropHeight = sourceWidth / sourceHeight > ratio ? sourceHeight : sourceWidth / ratio;
  const scale = Math.min(1, maxWidth / cropWidth, maxHeight / cropHeight);
  return {
    sourceX: (sourceWidth - cropWidth) / 2,
    sourceY: (sourceHeight - cropHeight) / 2,
    sourceWidth: cropWidth,
    sourceHeight: cropHeight,
    width: Math.max(1, Math.round(cropWidth * scale)),
    height: Math.max(1, Math.round(cropHeight * scale)),
  };
}

export function applyClassicMonochrome(image: Pick<ImageData, "data" | "width" | "height">): void {
  const { data, width, height } = image;
  const tones = new Float32Array(width * height);
  for (let pixel = 0; pixel < tones.length; pixel++) {
    const offset = pixel * 4;
    const luminance = data[offset] * 0.2126 + data[offset + 1] * 0.7152 + data[offset + 2] * 0.0722;
    const contrasted = Math.max(0, Math.min(255, (luminance - 127.5) * MONOCHROME_SETTINGS.contrast + 127.5));
    tones[pixel] = contrasted * MONOCHROME_SETTINGS.brightness;
  }

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const pixel = y * width + x;
      let value = tones[pixel];
      if (x > 0 && x < width - 1 && y > 0 && y < height - 1) {
        const blurred = (
          tones[pixel - width - 1] + tones[pixel - width] * 2 + tones[pixel - width + 1]
          + tones[pixel - 1] * 2 + tones[pixel] * 4 + tones[pixel + 1] * 2
          + tones[pixel + width - 1] + tones[pixel + width] * 2 + tones[pixel + width + 1]
        ) / 16;
        const detail = value - blurred;
        if (Math.abs(detail) >= MONOCHROME_SETTINGS.detailThreshold) {
          value += Math.max(-MONOCHROME_SETTINGS.maxDetailBoost, Math.min(MONOCHROME_SETTINGS.maxDetailBoost, detail * MONOCHROME_SETTINGS.sharpness));
        }
      }
      const gray = Math.round(Math.max(0, Math.min(255, value)));
      const offset = pixel * 4;
      data[offset] = data[offset + 1] = data[offset + 2] = gray;
    }
  }
}

// Classic stays intact. Each preset is baked into the photo before frame/export.
export const VINTAGE_FILM_SETTINGS = {
  softnessPx: 0.2,
  referenceWidth: 920,
  detailAmount: 0.65,
  detailThreshold: 2.5,
  maxDetailBoost: 8,
  glowThreshold: 0.72,
  glowStrength: 0.025,
  grainRms: 1.35,
  vignette: 0.08,
  warmTint: { red: 8.7, green: 0, blue: -7.5 },
} as const;

export const PHOTO_FILTER_PRESETS = {
  classic: { name: "Trắng đen", fallbackFilter: MONOCHROME_PREVIEW_FILTER },
  "vintage-bw-film": {
    name: "Vintage B&W Film",
    // Only a fallback while the first processed canvas frame is being prepared.
    fallbackFilter: "grayscale(1) sepia(0.08) contrast(1.18) brightness(1.04)",
  },
} as const;

export type PhotoFilterId = keyof typeof PHOTO_FILTER_PRESETS;
export const DEFAULT_PHOTO_FILTER: PhotoFilterId = "vintage-bw-film";
type PhotoPixels = Pick<ImageData, "data" | "width" | "height">;
export type PhotoFilterOptions = { seed?: number };

const clamp = (value: number, low: number, high: number) => Math.max(low, Math.min(high, value));
const smoothstep = (value: number) => { const t = clamp(value, 0, 1); return t * t * (3 - 2 * t); };

// A monotone Hermite curve gives a gentle toe and shoulder without clipping skin.
const curvePoints = [[0, 0.018], [0.08, 0.045], [0.2, 0.135], [0.4, 0.405], [0.6, 0.66], [0.8, 0.845], [1, 0.965]];
const curveSlopes = curvePoints.slice(1).map(([x, y], i) => (y - curvePoints[i][1]) / (x - curvePoints[i][0]));
const curveTangents = curvePoints.map((_, i) => i === 0 ? curveSlopes[0] : i === curvePoints.length - 1 ? curveSlopes[i - 1]
  : 2 / (1 / curveSlopes[i - 1] + 1 / curveSlopes[i]));
const filmCurve = Float32Array.from({ length: 4096 }, (_, i) => {
  const input = i / 4095;
  let segment = 0;
  while (segment < curvePoints.length - 2 && input > curvePoints[segment + 1][0]) segment++;
  const [x0, y0] = curvePoints[segment];
  const [x1, y1] = curvePoints[segment + 1];
  const t = (input - x0) / (x1 - x0);
  const t2 = t * t; const t3 = t2 * t;
  return 255 * ((2 * t3 - 3 * t2 + 1) * y0 + (t3 - 2 * t2 + t) * (x1 - x0) * curveTangents[segment]
    + (-2 * t3 + 3 * t2) * y1 + (t3 - t2) * (x1 - x0) * curveTangents[segment + 1]);
});
const grainWeights = Float32Array.from({ length: 256 }, (_, i) => 0.3 + 0.7 * Math.sqrt(4 * (i / 255) * (1 - i / 255)));

// Shared by the GPU preview, so its film tones stay aligned with saved photos.
export function getVintageToneCurve(): Float32Array { return filmCurve.slice(); }

function createFilmWorkspace(width: number, height: number) {
  const size = width * height;
  const sigma = VINTAGE_FILM_SETTINGS.softnessPx * width / VINTAGE_FILM_SETTINGS.referenceWidth;
  const radius = Math.max(1, Math.ceil(sigma * 2));
  const kernel = Float32Array.from({ length: radius * 2 + 1 }, (_, i) => Math.exp(-((i - radius) ** 2) / (2 * sigma * sigma)));
  const total = kernel.reduce((sum, value) => sum + value, 0);
  for (let i = 0; i < kernel.length; i++) kernel[i] /= total;
  const vignette = new Float32Array(size);
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const nx = (x + 0.5) / width * 2 - 1; const ny = (y + 0.5) / height * 2 - 1;
    const falloff = smoothstep((Math.sqrt((nx * nx + ny * ny) / 2) - 0.5) / 0.5);
    vignette[y * width + x] = 1 - VINTAGE_FILM_SETTINGS.vignette * falloff;
  }
  return { width, height, kernel, vignette, tones: new Float32Array(size), temporary: new Float32Array(size), soft: new Float32Array(size), glow: new Float32Array(size) };
}
type FilmWorkspace = ReturnType<typeof createFilmWorkspace>;

function soften(work: FilmWorkspace) {
  const { width, height, kernel, tones, temporary, soft } = work;
  const radius = (kernel.length - 1) / 2;
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    let sum = 0;
    for (let k = -radius; k <= radius; k++) sum += tones[y * width + clamp(x + k, 0, width - 1)] * kernel[k + radius];
    temporary[y * width + x] = sum;
  }
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    let sum = 0;
    for (let k = -radius; k <= radius; k++) sum += temporary[clamp(y + k, 0, height - 1) * width + x] * kernel[k + radius];
    soft[y * width + x] = sum;
  }
}

function enhanceFilmDetail(work: FilmWorkspace) {
  const { width, height, tones, soft } = work;
  const step = Math.max(1, Math.round(width / VINTAGE_FILM_SETTINGS.referenceWidth));
  for (let y = step; y < height - step; y++) for (let x = step; x < width - step; x++) {
    const pixel = y * width + x;
    const row = width * step;
    const localAverage = (tones[pixel - row - step] + tones[pixel - row] * 2 + tones[pixel - row + step]
      + tones[pixel - step] * 2 + tones[pixel] * 4 + tones[pixel + step] * 2
      + tones[pixel + row - step] + tones[pixel + row] * 2 + tones[pixel + row + step]) / 16;
    const detail = tones[pixel] - localAverage;
    const magnitude = Math.max(0, Math.abs(detail) - VINTAGE_FILM_SETTINGS.detailThreshold);
    const boost = Math.sign(detail) * Math.min(VINTAGE_FILM_SETTINGS.maxDetailBoost, magnitude * VINTAGE_FILM_SETTINGS.detailAmount);
    // Protect deep shadows and bright skin from clipped sharpening halos.
    const protection = smoothstep(soft[pixel] / 24) * smoothstep((250 - soft[pixel]) / 36);
    soft[pixel] = clamp(soft[pixel] + boost * protection, 0, 250);
  }
}

// Sliding window blur is O(pixels), even for a large highlight bloom radius.
function bloom(work: FilmWorkspace) {
  const { width, height, glow, temporary } = work;
  const radius = Math.max(1, Math.round(width * 0.008));
  const divisor = radius * 2 + 1;
  for (let y = 0; y < height; y++) {
    const row = y * width;
    let sum = 0;
    for (let k = -radius; k <= radius; k++) sum += glow[row + clamp(k, 0, width - 1)];
    for (let x = 0; x < width; x++) {
      temporary[row + x] = sum / divisor;
      sum += glow[row + clamp(x + radius + 1, 0, width - 1)] - glow[row + clamp(x - radius, 0, width - 1)];
    }
  }
  for (let x = 0; x < width; x++) {
    let sum = 0;
    for (let k = -radius; k <= radius; k++) sum += temporary[clamp(k, 0, height - 1) * width + x];
    for (let y = 0; y < height; y++) {
      glow[y * width + x] = sum / divisor;
      sum += temporary[clamp(y + radius + 1, 0, height - 1) * width + x] - temporary[clamp(y - radius, 0, height - 1) * width + x];
    }
  }
}

function applyVintageFilm(image: PhotoPixels, work: FilmWorkspace, seed: number) {
  const { data } = image;
  const { tones, soft, glow, vignette } = work;
  for (let pixel = 0; pixel < tones.length; pixel++) {
    const offset = pixel * 4;
    const luminance = data[offset] * 0.299 + data[offset + 1] * 0.587 + data[offset + 2] * 0.114;
    tones[pixel] = filmCurve[Math.round(luminance / 255 * 4095)];
  }
  soften(work);
  enhanceFilmDetail(work);
  for (let pixel = 0; pixel < tones.length; pixel++) {
    const highlight = Math.max(0, (soft[pixel] / 255 - VINTAGE_FILM_SETTINGS.glowThreshold) / (1 - VINTAGE_FILM_SETTINGS.glowThreshold));
    glow[pixel] = highlight * highlight * 255;
  }
  bloom(work);
  let random = (seed | 0) || 0x6d2b79f5;
  for (let pixel = 0; pixel < tones.length; pixel++) {
    // One neutral grain sample per pixel; never separate colored RGB noise.
    random ^= random << 13; random ^= random >>> 17; random ^= random << 5;
    const noise = ((random & 255) + ((random >>> 8) & 255) + ((random >>> 16) & 255) - 382.5) / 127.5;
    const base = soft[pixel];
    const glowLift = glow[pixel] * VINTAGE_FILM_SETTINGS.glowStrength * (1 - base / 255);
    const value = (base + glowLift) * vignette[pixel] + noise * VINTAGE_FILM_SETTINGS.grainRms * grainWeights[Math.round(base)];
    // Brown-black shadows and ivory mids, tapered back near white for headroom.
    const warmth = (0.35 + 0.65 * smoothstep(value / 76.5)) * (1 - 0.35 * smoothstep((value - 210) / 45));
    const offset = pixel * 4;
    data[offset] = clamp(Math.round(value + VINTAGE_FILM_SETTINGS.warmTint.red * warmth), 0, 255);
    data[offset + 1] = clamp(Math.round(value + VINTAGE_FILM_SETTINGS.warmTint.green * warmth), 0, 255);
    data[offset + 2] = clamp(Math.round(value + VINTAGE_FILM_SETTINGS.warmTint.blue * warmth), 0, 255);
    // Alpha and pixel coordinates are preserved. No face detection or warping.
  }
}

// Reuse buffers across preview frames; capture uses a fresh full-resolution processor.
export function createPhotoFilterProcessor(preset: PhotoFilterId = DEFAULT_PHOTO_FILTER) {
  let workspace: FilmWorkspace | undefined;
  return (image: PhotoPixels, options: PhotoFilterOptions = {}): void => {
    if (preset === "classic") { applyClassicMonochrome(image); return; }
    if (!workspace || workspace.width !== image.width || workspace.height !== image.height) workspace = createFilmWorkspace(image.width, image.height);
    applyVintageFilm(image, workspace, options.seed ?? 20261210);
  };
}

export function applyPhotoFilter(image: PhotoPixels, preset: PhotoFilterId = DEFAULT_PHOTO_FILTER, options: PhotoFilterOptions = {}): void {
  createPhotoFilterProcessor(preset)(image, options);
}
