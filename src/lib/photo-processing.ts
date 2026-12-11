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

// Normalized color parameters are shared with the GPU preview. This preset is
// intentionally independent of the two established monochrome processors.
export const KOREAN_BEAUTY_SETTINGS = {
  referenceWidth: 920,
  smoothing: 0.38,
  rangeSigma: 16 / 255,
  edgeLow: 10 / 255,
  edgeHigh: 30 / 255,
  exposure: 1.035,
  contrast: 1.04,
  saturation: 0.96,
  skinSaturation: 0.90,
  shadowLift: 0.004,
  skinBrightening: 0.075,
  sharpness: 0.65,
  coarseSharpness: 0.35,
  skinSharpnessProtection: 0.70,
  detailThreshold: 1 / 255,
  coarseDetailThreshold: 0.6 / 255,
  maxDetailBoost: 7 / 255,
  haloAllowance: 1 / 255,
  structureLow: 2 / 255,
  structureHigh: 10 / 255,
  glowStrength: 0.003,
  toeStart: 0.035,
  shoulderStart: 0.80,
  shoulderCompression: 1.6,
  highlightChromaCompression: 0.08,
  skinTintProtection: 0.6,
  shadowTintStart: 0.10,
  shadowTintEnd: 0.42,
  skinCreamStart: 0.30,
  skinCreamEnd: 0.70,
  shadowTint: [0, 0, 0],
  midtoneTint: [0, 0, 0],
  skinHighlightTint: [0.004, 0.003, -0.001],
} as const;

export const PHOTO_FILTER_PRESETS = {
  classic: { name: "Trắng đen", fallbackFilter: MONOCHROME_PREVIEW_FILTER },
  "vintage-bw-film": {
    name: "Vintage B&W Film",
    // Only a fallback while the first processed canvas frame is being prepared.
    fallbackFilter: "grayscale(1) sepia(0.08) contrast(1.18) brightness(1.04)",
  },
  koreanSoftBeauty: {
    name: "Korean Beauty",
    fallbackFilter: "brightness(1.035) contrast(1.04) saturate(0.96)",
  },
} as const;

export type PhotoFilterId = keyof typeof PHOTO_FILTER_PRESETS;
export const DEFAULT_PHOTO_FILTER: PhotoFilterId = "vintage-bw-film";
type PhotoPixels = Pick<ImageData, "data" | "width" | "height">;
export type PhotoFilterOptions = { seed?: number; filmGrain?: boolean };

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

const koreanSmoothstep = (low: number, high: number, value: number) => smoothstep((value - low) / (high - low));

/** A conservative color heuristic, not a face detector. Inputs are normalized RGB. */
export function getKoreanSkinConfidence(red: number, green: number, blue: number): number {
  const y = red * 0.299 + green * 0.587 + blue * 0.114;
  const cb = (blue - y) * 0.564 + 0.5;
  const cr = (red - y) * 0.713 + 0.5;
  const luminance = red * 0.2126 + green * 0.7152 + blue * 0.0722;
  const chroma = koreanSmoothstep(0.28, 0.34, cb) * (1 - koreanSmoothstep(0.50, 0.56, cb))
    * koreanSmoothstep(0.51, 0.55, cr) * (1 - koreanSmoothstep(0.68, 0.75, cr));
  const light = koreanSmoothstep(0.05, 0.14, luminance) * (1 - koreanSmoothstep(0.96, 1, luminance));
  // Red/pink lips have both stronger red chroma and more blue than most skin.
  const lips = koreanSmoothstep(0.66, 0.73, cr) * koreanSmoothstep(0.43, 0.49, cb);
  return chroma * light * (1 - lips);
}

/** Shared color math for the saved image and its GPU equivalent; no pixel moves. */
export function gradeKoreanBeautyRGB(
  red: number, green: number, blue: number, skinWeight = 0,
  localLight = red * 0.2126 + green * 0.7152 + blue * 0.0722,
  output: [number, number, number] = [0, 0, 0],
): [number, number, number] {
  const settings = KOREAN_BEAUTY_SETTINGS;
  const luminance = red * 0.2126 + green * 0.7152 + blue * 0.0722;
  let light = (luminance * settings.exposure - 0.5) * settings.contrast + 0.5
    + settings.shadowLift * (1 - luminance) * (1 - luminance);
  light += settings.skinBrightening * skinWeight * (1 - luminance)
    * koreanSmoothstep(0.06, 0.20, luminance) * (1 - koreanSmoothstep(0.75, 0.95, luminance));
  light += settings.glowStrength * koreanSmoothstep(0.55, 0.95, localLight) * (1 - light);
  // A smooth toe keeps black fabric deep without flattening dark hair detail.
  if (light < settings.toeStart) light = settings.toeStart * Math.exp((light - settings.toeStart) / settings.toeStart);
  if (light > settings.shoulderStart) {
    const shoulder = light - settings.shoulderStart;
    light = settings.shoulderStart + shoulder / (1 + settings.shoulderCompression * shoulder);
  }
  const chroma = (settings.saturation + (settings.skinSaturation - settings.saturation) * skinWeight)
    * (1 - settings.highlightChromaCompression * koreanSmoothstep(0.72, 1, luminance));
  // Keep scene neutrals and navy clean; the reference's cream paper and blue
  // backdrop are not a color cast to paint over every webcam scene.
  const skinProtection = 1 - settings.skinTintProtection * skinWeight;
  const shadow = (1 - koreanSmoothstep(settings.shadowTintStart, settings.shadowTintEnd, luminance)) * skinProtection;
  const middle = 4 * luminance * (1 - luminance) * skinProtection;
  const cream = skinWeight * koreanSmoothstep(settings.skinCreamStart, settings.skinCreamEnd, luminance)
    * (1 - koreanSmoothstep(0.85, 1, luminance));
  const redOffset = (red - luminance) * chroma + settings.shadowTint[0] * shadow
    + settings.midtoneTint[0] * middle + settings.skinHighlightTint[0] * cream;
  const greenOffset = (green - luminance) * chroma + settings.shadowTint[1] * shadow
    + settings.midtoneTint[1] * middle + settings.skinHighlightTint[1] * cream;
  const blueOffset = (blue - luminance) * chroma + settings.shadowTint[2] * shadow
    + settings.midtoneTint[2] * middle + settings.skinHighlightTint[2] * cream;
  // Compress chroma together before a channel clips, retaining highlight hue.
  const maximum = Math.max(redOffset, greenOffset, blueOffset);
  const minimum = Math.min(redOffset, greenOffset, blueOffset);
  let gamut = 1;
  if (maximum > 0) gamut = Math.min(gamut, (1 - light) / maximum);
  if (minimum < 0) gamut = Math.min(gamut, light / -minimum);
  output[0] = clamp(light + redOffset * gamut, 0, 1);
  output[1] = clamp(light + greenOffset * gamut, 0, 1);
  output[2] = clamp(light + blueOffset * gamut, 0, 1);
  return output;
}

function createKoreanBeautyWorkspace(width: number, height: number) {
  const size = width * height;
  return { width, height, source: new Uint8ClampedArray(size * 4), luma: new Float32Array(size), skin: new Float32Array(size) };
}
type KoreanBeautyWorkspace = ReturnType<typeof createKoreanBeautyWorkspace>;

function applyKoreanBeauty(image: PhotoPixels, work: KoreanBeautyWorkspace) {
  const { data, width, height } = image;
  const { source, luma, skin } = work;
  const settings = KOREAN_BEAUTY_SETTINGS;
  source.set(data);
  for (let pixel = 0; pixel < luma.length; pixel++) {
    const offset = pixel * 4;
    const red = source[offset] / 255; const green = source[offset + 1] / 255; const blue = source[offset + 2] / 255;
    luma[pixel] = red * 0.2126 + green * 0.7152 + blue * 0.0722;
    skin[pixel] = getKoreanSkinConfidence(red, green, blue);
  }
  const radius = Math.max(1, Math.round(width / settings.referenceWidth));
  const inverseVariance = 1 / (settings.rangeSigma * settings.rangeSigma);
  // Reuse this tuple instead of allocating an RGB object for every source pixel.
  const graded: [number, number, number] = [0, 0, 0];
  for (let y = 0; y < height; y++) for (let x = 0; x < width; x++) {
    const pixel = y * width + x;
    const offset = pixel * 4;
    const centerLuma = luma[pixel];
    const centerSkin = skin[pixel];
    let totalWeight = 0; let redSum = 0; let greenSum = 0; let blueSum = 0;
    let gaussian = 0; let edge = 0;
    let minimum = centerLuma; let maximum = centerLuma;
    let gradientX = 0; let gradientY = 0;
    for (let dy = -1; dy <= 1; dy++) {
      const row = clamp(y + dy * radius, 0, height - 1) * width;
      for (let dx = -1; dx <= 1; dx++) {
        const neighbor = row + clamp(x + dx * radius, 0, width - 1);
        const neighborOffset = neighbor * 4;
        const spatial = (dx === 0 ? 2 : 1) * (dy === 0 ? 2 : 1);
        const neighborLuma = luma[neighbor];
        const difference = neighborLuma - centerLuma;
        const weight = spatial / (1 + difference * difference * inverseVariance) * (0.15 + 0.85 * skin[neighbor]);
        totalWeight += weight;
        redSum += source[neighborOffset] * weight;
        greenSum += source[neighborOffset + 1] * weight;
        blueSum += source[neighborOffset + 2] * weight;
        gaussian += neighborLuma * spatial / 16;
        gradientX += neighborLuma * dx * spatial / 8;
        gradientY += neighborLuma * dy * spatial / 8;
        minimum = Math.min(minimum, neighborLuma);
        maximum = Math.max(maximum, neighborLuma);
        edge = Math.max(edge, Math.abs(difference));
      }
    }
    const edgeProtection = 1 - koreanSmoothstep(settings.edgeLow, settings.edgeHigh, edge);
    const amount = settings.smoothing * centerSkin * edgeProtection;
    let red = (source[offset] + (redSum / totalWeight - source[offset]) * amount) / 255;
    let green = (source[offset + 1] + (greenSum / totalWeight - source[offset + 1]) * amount) / 255;
    let blue = (source[offset + 2] + (blueSum / totalWeight - source[offset + 2]) * amount) / 255;
    // The wider band recovers local contrast in softly focused webcam edges.
    // Only luminance is enhanced: skin hue and geometry stay unchanged.
    let wideGaussian = 0; let wideGradientX = 0; let wideGradientY = 0;
    for (let dy = -1; dy <= 1; dy++) {
      const row = clamp(y + dy * radius * 2, 0, height - 1) * width;
      for (let dx = -1; dx <= 1; dx++) {
        const neighborLuma = luma[row + clamp(x + dx * radius * 2, 0, width - 1)];
        const spatial = (dx === 0 ? 2 : 1) * (dy === 0 ? 2 : 1);
        wideGaussian += neighborLuma * spatial / 16;
        wideGradientX += neighborLuma * dx * spatial / 8;
        wideGradientY += neighborLuma * dy * spatial / 8;
      }
    }
    const fine = centerLuma - gaussian;
    const coarse = gaussian - wideGaussian;
    const fineDetail = Math.sign(fine) * Math.max(0, Math.abs(fine) - settings.detailThreshold);
    const coarseDetail = Math.sign(coarse) * Math.max(0, Math.abs(coarse) - settings.coarseDetailThreshold);
    // Opposing gradients suppress sharpening of isolated noise/flat skin.
    const structure = koreanSmoothstep(settings.structureLow, settings.structureHigh,
      Math.max(Math.abs(gradientX), Math.abs(gradientY), Math.abs(wideGradientX) * 0.5, Math.abs(wideGradientY) * 0.5));
    const toneProtection = koreanSmoothstep(6 / 255, 28 / 255, centerLuma)
      * (1 - koreanSmoothstep(225 / 255, 250 / 255, centerLuma));
    const skinProtection = 1 - settings.skinSharpnessProtection * centerSkin * edgeProtection;
    let boost = clamp(fineDetail * settings.sharpness + coarseDetail * settings.coarseSharpness,
      -settings.maxDetailBoost, settings.maxDetailBoost) * structure * toneProtection * skinProtection;
    // Local source bounds stop bright/dark rings around already-sharp features.
    boost = clamp(centerLuma + boost, minimum - settings.haloAllowance, maximum + settings.haloAllowance) - centerLuma;
    red += boost; green += boost; blue += boost;
    gradeKoreanBeautyRGB(red, green, blue, centerSkin * edgeProtection, gaussian, graded);
    data[offset] = Math.round(graded[0] * 255);
    data[offset + 1] = Math.round(graded[1] * 255);
    data[offset + 2] = Math.round(graded[2] * 255);
    // Source alpha is untouched; only the RGB values at this same coordinate change.
  }
}

// Reuse buffers across preview frames; capture uses a fresh full-resolution processor.
export function createPhotoFilterProcessor(preset: PhotoFilterId = DEFAULT_PHOTO_FILTER) {
  let workspace: FilmWorkspace | undefined;
  let beautyWorkspace: KoreanBeautyWorkspace | undefined;
  return (image: PhotoPixels, options: PhotoFilterOptions = {}): void => {
    if (preset === "classic") { applyClassicMonochrome(image); return; }
    if (preset === "koreanSoftBeauty") {
      if (!beautyWorkspace || beautyWorkspace.width !== image.width || beautyWorkspace.height !== image.height) beautyWorkspace = createKoreanBeautyWorkspace(image.width, image.height);
      applyKoreanBeauty(image, beautyWorkspace);
      if (options.filmGrain) applyBeautyFilmGrain(image, options.seed ?? 20261211, beautyWorkspace.luma);
      return;
    }
    if (!workspace || workspace.width !== image.width || workspace.height !== image.height) workspace = createFilmWorkspace(image.width, image.height);
    applyVintageFilm(image, workspace, options.seed ?? 20261210);
  };
}

export function applyPhotoFilter(image: PhotoPixels, preset: PhotoFilterId = DEFAULT_PHOTO_FILTER, options: PhotoFilterOptions = {}): void {
  createPhotoFilterProcessor(preset)(image, options);
}

/** A restrained capture finish for the clean studio photobooth reference. */
export const BEAUTY_FILM_GRAIN_SETTINGS = {
  referenceWidth: 920,
  referenceSize: 0.8,
  grainRms: 1.1,
  maxOffset: 3,
} as const;

/** Neutral, seeded grain at the same coordinates; no blur, warp or color tint. */
export function applyBeautyFilmGrain(image: PhotoPixels, seed: number, sourceLuma: Float32Array) {
  const { data, width, height } = image;
  const settings = BEAUTY_FILM_GRAIN_SETTINGS;
  const size = Math.max(1, width / settings.referenceWidth * settings.referenceSize);
  const columns = Math.ceil((width - 1) / size) + 2;
  const rows = Math.ceil((height - 1) / size) + 2;
  // A small correlated component gives grain body when a native camera image
  // is reduced into a strip. Fine independent grain avoids a regular grid.
  let random = (seed | 0) || 0x6d2b79f5;
  const noise = () => {
    random ^= random << 13; random ^= random >>> 17; random ^= random << 5;
    return ((random & 255) + ((random >>> 8) & 255) + ((random >>> 16) & 255) - 382.5) / 127.5;
  };
  const field = Float32Array.from({ length: columns * rows }, noise);
  for (let y = 0; y < height; y++) {
    const gy = y / size, row = Math.floor(gy), fy = gy - row;
    const varianceY = (1 - fy) ** 2 + fy ** 2;
    for (let x = 0; x < width; x++) {
      const pixel = y * width + x, offset = pixel * 4;
      if (data[offset + 3] === 0) continue;
      const gx = x / size, column = Math.floor(gx), fx = gx - column;
      const corner = row * columns + column;
      const upper = field[corner] * (1 - fx) + field[corner + 1] * fx;
      const lower = field[corner + columns] * (1 - fx) + field[corner + columns + 1] * fx;
      const correlated = (upper * (1 - fy) + lower * fy)
        / Math.sqrt(((1 - fx) ** 2 + fx ** 2) * varianceY);
      const red = data[offset], green = data[offset + 1], blue = data[offset + 2];
      const light = (red * 0.2126 + green * 0.7152 + blue * 0.0722) / 255;
      const toneWeight = 0.24 + 0.76 * Math.sqrt(4 * light * (1 - light));
      const center = sourceLuma[pixel];
      const edge = Math.max(
        Math.abs(center - sourceLuma[pixel + (x + 1 < width ? 1 : 0)]),
        Math.abs(center - sourceLuma[pixel - (x > 0 ? 1 : 0)]),
        Math.abs(center - sourceLuma[pixel + (y + 1 < height ? width : 0)]),
        Math.abs(center - sourceLuma[pixel - (y > 0 ? width : 0)]),
      );
      const edgeWeight = 1 - 0.5 * Math.min(1, edge / 0.14);
      // A shared integer offset keeps RGB channel differences exactly intact.
      // Symmetric headroom prevents colored clipping and lifted black specks.
      const headroom = Math.min(red, green, blue, 255 - red, 255 - green, 255 - blue);
      const strength = settings.grainRms * toneWeight * edgeWeight * Math.min(1, headroom / 12);
      const limit = Math.min(settings.maxOffset, headroom);
      const shift = Math.max(-limit, Math.min(limit, Math.round((correlated * 0.8 + noise() * 0.6) * strength)));
      data[offset] = red + shift;
      data[offset + 1] = green + shift;
      data[offset + 2] = blue + shift;
    }
  }
}
