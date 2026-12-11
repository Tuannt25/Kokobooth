import {
  getCaptureGeometry,
  getVintageToneCurve,
  MONOCHROME_SETTINGS,
  VINTAGE_FILM_SETTINGS,
  type PhotoFilterId,
} from "./photo-processing";
import { createKoreanBeautyPreviewRenderer } from "./korean-beauty-shader";

export type PhotoPreviewRenderer = {
  render: (video: HTMLVideoElement) => boolean;
  destroy: () => void;
  setQuality?: (scale: number) => void;
};

const vertexSource = `
  attribute vec2 a_position;
  varying vec2 v_uv;
  void main() {
    v_uv = a_position * 0.5 + 0.5;
    gl_Position = vec4(a_position, 0.0, 1.0);
  }
`;

const fragmentSource = `
  #ifdef GL_FRAGMENT_PRECISION_HIGH
  precision highp float;
  #else
  precision mediump float;
  #endif
  varying vec2 v_uv;
  uniform sampler2D u_video;
  uniform sampler2D u_curve;
  uniform vec4 u_crop;
  uniform vec2 u_size;
  uniform float u_curveWidth;
  uniform float u_vintage;
  uniform vec4 u_detail;
  uniform vec4 u_film;
  uniform vec3 u_tint;
  uniform vec2 u_classic;

  float tone(vec2 uv) {
    vec3 color = texture2D(u_video, clamp(uv, u_crop.xy, u_crop.xy + u_crop.zw)).rgb;
    if (u_vintage < 0.5) {
      float luminance = dot(color, vec3(0.2126, 0.7152, 0.0722));
      return clamp((luminance - 0.5) * u_classic.x + 0.5, 0.0, 1.0) * u_classic.y;
    }
    float luminance = dot(color, vec3(0.299, 0.587, 0.114));
    vec2 encodedTone = texture2D(u_curve, vec2((luminance * (u_curveWidth - 1.0) + 0.5) / u_curveWidth, 0.5)).rg;
    // A linear decode also preserves interpolation across high-byte changes.
    return dot(encodedTone, vec2(65280.0, 255.0)) / 65535.0;
  }

  float random(vec2 point) {
    vec3 p = fract(vec3(point.xyx) * 0.1031);
    p += dot(p, p.yzx + 33.33);
    return fract((p.x + p.y) * p.z);
  }

  float highlight(float value) {
    float light = max(0.0, (value - u_film.x) / (1.0 - u_film.x));
    return light * light;
  }

  void main() {
    // Upload is flipped vertically. This is the only horizontal mirror.
    vec2 uv = u_crop.xy + vec2(1.0 - v_uv.x, v_uv.y) * u_crop.zw;
    vec2 stepUV = u_crop.zw / u_size;
    // Vintage detail has a fixed visual radius relative to the printed photo.
    if (u_vintage > 0.5) stepUV *= max(1.0, floor(u_size.x / 920.0 + 0.5));
    float center = tone(uv);
    float left = tone(uv - vec2(stepUV.x, 0.0));
    float right = tone(uv + vec2(stepUV.x, 0.0));
    float above = tone(uv + vec2(0.0, stepUV.y));
    float below = tone(uv - vec2(0.0, stepUV.y));
    float diagonals = tone(uv + stepUV) + tone(uv - stepUV)
      + tone(uv + vec2(stepUV.x, -stepUV.y)) + tone(uv + vec2(-stepUV.x, stepUV.y));
    float blurred = (center * 4.0 + (left + right + above + below) * 2.0 + diagonals) / 16.0;
    float detail = center - blurred;
    float value = center;
    if (u_vintage < 0.5) {
      if (abs(detail) >= u_detail.y) value += clamp(detail * u_detail.x, -u_detail.z, u_detail.z);
      gl_FragColor = vec4(vec3(clamp(value, 0.0, 1.0)), 1.0);
      return;
    }

    float enhancement = sign(detail) * max(0.0, abs(detail) - u_detail.y) * u_detail.x;
    float protection = smoothstep(0.0, 1.0, center / (24.0 / 255.0))
      * smoothstep(0.0, 1.0, (250.0 / 255.0 - center) / (36.0 / 255.0));
    value += clamp(enhancement, -u_detail.z, u_detail.z) * protection;
    // Very slight softness, while retaining the restored facial edge detail.
    value = mix(value, blurred, u_detail.w);
    vec2 glowStep = u_crop.zw * 0.008;
    float glow = (highlight(center) + highlight(tone(uv + vec2(glowStep.x, 0.0)))
      + highlight(tone(uv - vec2(glowStep.x, 0.0)))
      + highlight(tone(uv + vec2(0.0, glowStep.y)))
      + highlight(tone(uv - vec2(0.0, glowStep.y)))) * 0.2;
    value += glow * u_film.y * (1.0 - center);
    vec2 corner = v_uv * 2.0 - 1.0;
    float vignette = smoothstep(0.0, 1.0, (sqrt(dot(corner, corner) * 0.5) - 0.5) * 2.0);
    value *= 1.0 - u_film.w * vignette;
    vec2 grainPoint = floor(v_uv * u_size);
    float noise = (random(grainPoint) + random(grainPoint + vec2(41.0, 17.0))
      + random(grainPoint + vec2(19.0, 73.0)) - 1.5) * 2.0;
    float weight = 0.3 + 0.7 * sqrt(max(0.0, 4.0 * center * (1.0 - center)));
    value += noise * u_film.z * weight;
    float warmth = (0.35 + 0.65 * smoothstep(0.0, 1.0, value / 0.3))
      * (1.0 - 0.35 * smoothstep(0.0, 1.0, (value - 210.0 / 255.0) / (45.0 / 255.0)));
    gl_FragColor = vec4(clamp(vec3(value) + u_tint * warmth, 0.0, 1.0), 1.0);
  }
`;

type Resources = {
  program: WebGLProgram;
  vertices: WebGLBuffer;
  video: WebGLTexture;
  curve: WebGLTexture;
  position: number;
  crop: WebGLUniformLocation;
  size: WebGLUniformLocation;
};

/** Preview never reads pixels back to the CPU. Final captures use the full-size CPU processor. */
export function createPhotoPreviewRenderer(canvas: HTMLCanvasElement, preset: PhotoFilterId): PhotoPreviewRenderer | null {
  if (preset === "koreanSoftBeauty") return createKoreanBeautyPreviewRenderer(canvas);
  let gl: WebGLRenderingContext | null;
  try {
    gl = canvas.getContext("webgl", {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: false,
      powerPreference: "low-power",
    });
  } catch { return null; }
  if (!gl) return null;
  let destroyed = false;
  let resources: Resources | null = null;

  function initialize(): Resources | null {
    const shaders: WebGLShader[] = [];
    const textures: WebGLTexture[] = [];
    let program: WebGLProgram | null = null;
    let vertices: WebGLBuffer | null = null;
    try {
      for (const [kind, source] of [[gl!.VERTEX_SHADER, vertexSource], [gl!.FRAGMENT_SHADER, fragmentSource]] as const) {
        const shader = gl!.createShader(kind);
        if (!shader) throw new Error("Preview shader unavailable");
        shaders.push(shader);
        gl!.shaderSource(shader, source);
        gl!.compileShader(shader);
        if (!gl!.getShaderParameter(shader, gl!.COMPILE_STATUS)) throw new Error("Preview shader compilation failed");
      }
      program = gl!.createProgram();
      vertices = gl!.createBuffer();
      if (!program || !vertices) throw new Error("Preview resources unavailable");
      shaders.forEach((shader) => gl!.attachShader(program!, shader));
      gl!.linkProgram(program);
      if (!gl!.getProgramParameter(program, gl!.LINK_STATUS)) throw new Error("Preview program linking failed");
      gl!.useProgram(program);
      const position = gl!.getAttribLocation(program, "a_position");
      if (position < 0) throw new Error("Preview position unavailable");
      gl!.bindBuffer(gl!.ARRAY_BUFFER, vertices);
      gl!.bufferData(gl!.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl!.STATIC_DRAW);
      gl!.enableVertexAttribArray(position);
      gl!.vertexAttribPointer(position, 2, gl!.FLOAT, false, 0, 0);

      function texture(unit: number) {
        const result = gl!.createTexture();
        if (!result) throw new Error("Preview texture unavailable");
        textures.push(result);
        gl!.activeTexture(gl!.TEXTURE0 + unit);
        gl!.bindTexture(gl!.TEXTURE_2D, result);
        gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MIN_FILTER, gl!.LINEAR);
        gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_MAG_FILTER, gl!.LINEAR);
        gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_WRAP_S, gl!.CLAMP_TO_EDGE);
        gl!.texParameteri(gl!.TEXTURE_2D, gl!.TEXTURE_WRAP_T, gl!.CLAMP_TO_EDGE);
        return result;
      }
      const video = texture(0);
      // Initialize before the first live frame to keep the sampler complete.
      gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.RGBA, 1, 1, 0, gl!.RGBA, gl!.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
      const curve = texture(1);
      const values = getVintageToneCurve();
      const curveWidth = Math.min(values.length, gl!.getParameter(gl!.MAX_TEXTURE_SIZE) as number);
      const packed = new Uint8Array(curveWidth * 4);
      for (let index = 0; index < curveWidth; index++) {
        const coordinate = index / (curveWidth - 1) * (values.length - 1);
        const lower = Math.floor(coordinate);
        const value = values[lower] + (values[Math.min(lower + 1, values.length - 1)] - values[lower]) * (coordinate - lower);
        const encoded = Math.round(value / 255 * 65535);
        packed[index * 4] = encoded >>> 8;
        packed[index * 4 + 1] = encoded & 255;
        packed[index * 4 + 3] = 255;
      }
      gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.RGBA, curveWidth, 1, 0, gl!.RGBA, gl!.UNSIGNED_BYTE, packed);
      const location = (name: string) => {
        const result = gl!.getUniformLocation(program!, name);
        if (result === null) throw new Error(`Preview uniform ${name} unavailable`);
        return result;
      };
      gl!.uniform1i(location("u_video"), 0);
      gl!.uniform1i(location("u_curve"), 1);
      gl!.uniform1f(location("u_curveWidth"), curveWidth);
      const vintage = preset === "vintage-bw-film";
      gl!.uniform1f(location("u_vintage"), Number(vintage));
      gl!.uniform4f(location("u_detail"),
        vintage ? VINTAGE_FILM_SETTINGS.detailAmount : MONOCHROME_SETTINGS.sharpness,
        (vintage ? VINTAGE_FILM_SETTINGS.detailThreshold : MONOCHROME_SETTINGS.detailThreshold) / 255,
        (vintage ? VINTAGE_FILM_SETTINGS.maxDetailBoost : MONOCHROME_SETTINGS.maxDetailBoost) / 255,
        vintage ? Math.min(0.015, VINTAGE_FILM_SETTINGS.softnessPx * 0.02) : 0);
      gl!.uniform4f(location("u_film"), VINTAGE_FILM_SETTINGS.glowThreshold, VINTAGE_FILM_SETTINGS.glowStrength,
        VINTAGE_FILM_SETTINGS.grainRms / 255, VINTAGE_FILM_SETTINGS.vignette);
      gl!.uniform3f(location("u_tint"), VINTAGE_FILM_SETTINGS.warmTint.red / 255,
        VINTAGE_FILM_SETTINGS.warmTint.green / 255, VINTAGE_FILM_SETTINGS.warmTint.blue / 255);
      gl!.uniform2f(location("u_classic"), MONOCHROME_SETTINGS.contrast, MONOCHROME_SETTINGS.brightness);
      gl!.disable(gl!.DEPTH_TEST);
      gl!.disable(gl!.BLEND);
      gl!.pixelStorei(gl!.UNPACK_FLIP_Y_WEBGL, true);
      return { program, vertices, video, curve, position, crop: location("u_crop"), size: location("u_size") };
    } catch {
      gl!.useProgram(null);
      textures.forEach((texture) => gl!.deleteTexture(texture));
      if (vertices) gl!.deleteBuffer(vertices);
      if (program) gl!.deleteProgram(program);
      return null;
    } finally {
      shaders.forEach((shader) => gl!.deleteShader(shader));
    }
  }

  function release() {
    if (!resources) return;
    gl!.useProgram(null);
    gl!.disableVertexAttribArray(resources.position);
    gl!.bindBuffer(gl!.ARRAY_BUFFER, null);
    gl!.deleteTexture(resources.video);
    gl!.deleteTexture(resources.curve);
    gl!.deleteBuffer(resources.vertices);
    gl!.deleteProgram(resources.program);
    resources = null;
  }
  function lost(event: Event) {
    event.preventDefault();
    canvas.dataset.ready = "false";
    // Context loss invalidates its objects. The restored context needs fresh ones.
    resources = null;
  }
  function restored() {
    if (!destroyed) resources = initialize();
  }

  resources = initialize();
  if (!resources) return null;
  canvas.addEventListener("webglcontextlost", lost);
  canvas.addEventListener("webglcontextrestored", restored);

  return {
    render(video) {
      if (destroyed || !resources || gl!.isContextLost() || video.readyState < 2 || !video.videoWidth || !video.videoHeight) return false;
      try {
        const targetWidth = Math.min(960, Math.max(384,
          Math.ceil((canvas.clientWidth || 640) * Math.min(window.devicePixelRatio || 1, 1.5) / 4) * 4));
        const geometry = getCaptureGeometry(video.videoWidth, video.videoHeight, targetWidth, targetWidth * 3 / 4);
        if (canvas.width !== geometry.width || canvas.height !== geometry.height) {
          canvas.width = geometry.width;
          canvas.height = geometry.height;
        }
        gl!.viewport(0, 0, canvas.width, canvas.height);
        gl!.useProgram(resources.program);
        gl!.bindBuffer(gl!.ARRAY_BUFFER, resources.vertices);
        gl!.enableVertexAttribArray(resources.position);
        gl!.vertexAttribPointer(resources.position, 2, gl!.FLOAT, false, 0, 0);
        gl!.uniform4f(resources.crop, geometry.sourceX / video.videoWidth, geometry.sourceY / video.videoHeight,
          geometry.sourceWidth / video.videoWidth, geometry.sourceHeight / video.videoHeight);
        gl!.uniform2f(resources.size, canvas.width, canvas.height);
        gl!.activeTexture(gl!.TEXTURE1);
        gl!.bindTexture(gl!.TEXTURE_2D, resources.curve);
        gl!.activeTexture(gl!.TEXTURE0);
        gl!.bindTexture(gl!.TEXTURE_2D, resources.video);
        gl!.texImage2D(gl!.TEXTURE_2D, 0, gl!.RGBA, gl!.RGBA, gl!.UNSIGNED_BYTE, video);
        gl!.drawArrays(gl!.TRIANGLE_STRIP, 0, 4);
        return true;
      } catch {
        canvas.dataset.ready = "false";
        return false;
      }
    },
    destroy() {
      if (destroyed) return;
      destroyed = true;
      canvas.removeEventListener("webglcontextlost", lost);
      canvas.removeEventListener("webglcontextrestored", restored);
      canvas.dataset.ready = "false";
      release();
    },
  };
}
