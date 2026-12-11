import { getCaptureGeometry, KOREAN_BEAUTY_SETTINGS } from "./photo-processing";
import type { PhotoPreviewRenderer } from "./photo-preview";

const vertexSource = `
  attribute vec2 a_position;
  varying vec2 v_uv;
  void main() {
    v_uv = a_position * 0.5 + 0.5;
    gl_Position = vec4(a_position, 0.0, 1.0);
  }
`;

// Interpolating the shared settings as GLSL constants avoids per-frame uniforms
// and keeps the CPU capture and GPU preview on the same color recipe.
const f = (value: number) => value.toFixed(10);
const settings = KOREAN_BEAUTY_SETTINGS;
const fragmentSource = `
  #ifdef GL_FRAGMENT_PRECISION_HIGH
  precision highp float;
  #else
  precision mediump float;
  #endif
  varying vec2 v_uv;
  uniform sampler2D u_video;
  uniform vec4 u_crop;
  uniform vec2 u_size;
  const vec3 LUMA = vec3(0.2126, 0.7152, 0.0722);

  float skinConfidence(vec3 color) {
    float y = dot(color, LUMA);
    float chromaY = dot(color, vec3(0.299, 0.587, 0.114));
    float cb = (color.b - chromaY) * 0.564 + 0.5;
    float cr = (color.r - chromaY) * 0.713 + 0.5;
    float skin = smoothstep(0.28, 0.34, cb) * (1.0 - smoothstep(0.50, 0.56, cb))
      * smoothstep(0.51, 0.55, cr) * (1.0 - smoothstep(0.68, 0.75, cr))
      * smoothstep(0.05, 0.14, y) * (1.0 - smoothstep(0.96, 1.0, y));
    // Strong red/magenta pixels are likely lips rather than skin.
    return skin * (1.0 - smoothstep(0.66, 0.73, cr) * smoothstep(0.43, 0.49, cb));
  }

  vec3 sampleColor(vec2 uv) {
    vec2 halfPixel = u_crop.zw / (u_size * 2.0);
    return texture2D(u_video, clamp(uv, u_crop.xy + halfPixel, u_crop.xy + u_crop.zw - halfPixel)).rgb;
  }

  void neighbor(vec2 uv, vec2 direction, float spatial, float centerY, inout vec3 sum, inout float weights,
    inout vec4 local, inout vec2 limits) {
    vec3 color = sampleColor(uv);
    float y = dot(color, LUMA);
    float delta = y - centerY;
    float range = delta / ${f(settings.rangeSigma)};
    float weight = spatial / (1.0 + range * range) * (0.15 + 0.85 * skinConfidence(color));
    sum += color * weight;
    weights += weight;
    local.x += y * spatial;
    local.yz += y * direction * spatial * 0.125;
    local.w = max(local.w, abs(delta));
    limits = vec2(min(limits.x, y), max(limits.y, y));
  }

  void distantNeighbor(vec2 uv, vec2 direction, float spatial, inout vec3 local) {
    float y = dot(sampleColor(uv), LUMA);
    local.x += y * spatial;
    local.yz += y * direction * spatial * 0.125;
  }

  float softThreshold(float detail, float threshold) {
    return sign(detail) * max(0.0, abs(detail) - threshold);
  }

  vec3 grade(vec3 color, float skin, float edgeProtection, float localLuma) {
    float y = dot(color, LUMA);
    float effectiveSkin = skin * edgeProtection;
    float target = (y * ${f(settings.exposure)} - 0.5) * ${f(settings.contrast)} + 0.5;
    target += ${f(settings.shadowLift)} * (1.0 - y) * (1.0 - y);
    target += ${f(settings.skinBrightening)} * effectiveSkin * (1.0 - y)
      * smoothstep(0.06, 0.20, y) * (1.0 - smoothstep(0.75, 0.95, y));
    target += ${f(settings.glowStrength)} * smoothstep(0.55, 0.95, localLuma) * (1.0 - target);
    if (target < ${f(settings.toeStart)}) {
      target = ${f(settings.toeStart)} * exp((target - ${f(settings.toeStart)}) / ${f(settings.toeStart)});
    }
    if (target > ${f(settings.shoulderStart)}) {
      target = ${f(settings.shoulderStart)} + (target - ${f(settings.shoulderStart)})
        / (1.0 + ${f(settings.shoulderCompression)} * (target - ${f(settings.shoulderStart)}));
    }
    float chroma = (${f(settings.saturation)} + (${f(settings.skinSaturation)} - ${f(settings.saturation)}) * effectiveSkin)
      * (1.0 - ${f(settings.highlightChromaCompression)} * smoothstep(0.72, 1.0, y));
    float tintProtection = 1.0 - ${f(settings.skinTintProtection)} * effectiveSkin;
    float shadowMask = (1.0 - smoothstep(${f(settings.shadowTintStart)}, ${f(settings.shadowTintEnd)}, y)) * tintProtection;
    float midMask = 4.0 * y * (1.0 - y) * tintProtection;
    float creamMask = effectiveSkin * smoothstep(${f(settings.skinCreamStart)}, ${f(settings.skinCreamEnd)}, y)
      * (1.0 - smoothstep(0.85, 1.0, y));
    vec3 offset = (color - vec3(y)) * chroma
      + vec3(${settings.shadowTint.map(f).join(", ")}) * shadowMask
      + vec3(${settings.midtoneTint.map(f).join(", ")}) * midMask
      + vec3(${settings.skinHighlightTint.map(f).join(", ")}) * creamMask;
    // Fit chroma into the tone's remaining headroom without clipping channels.
    float maximum = max(offset.r, max(offset.g, offset.b));
    float minimum = min(offset.r, min(offset.g, offset.b));
    float scale = 1.0;
    if (maximum > 0.0) scale = min(scale, (1.0 - target) / maximum);
    if (minimum < 0.0) scale = min(scale, target / -minimum);
    return clamp(vec3(target) + offset * scale, 0.0, 1.0);
  }

  void main() {
    // Same centered crop and single horizontal mirror as the existing preview.
    vec2 uv = u_crop.xy + vec2(1.0 - v_uv.x, v_uv.y) * u_crop.zw;
    vec2 stepUV = u_crop.zw / u_size * max(1.0, floor(u_size.x / ${f(settings.referenceWidth)} + 0.5));
    vec3 center = sampleColor(uv);
    float centerY = dot(center, LUMA);
    float skin = skinConfidence(center);
    float weights = 4.0 * (0.15 + 0.85 * skin);
    vec3 sum = center * weights;
    // Near samples serve both skin smoothing and fine edge measurements.
    vec4 near = vec4(centerY * 4.0, 0.0, 0.0, 0.0);
    vec2 limits = vec2(centerY);
    neighbor(uv + vec2(stepUV.x, 0.0), vec2(1.0, 0.0), 2.0, centerY, sum, weights, near, limits);
    neighbor(uv - vec2(stepUV.x, 0.0), vec2(-1.0, 0.0), 2.0, centerY, sum, weights, near, limits);
    neighbor(uv + vec2(0.0, stepUV.y), vec2(0.0, 1.0), 2.0, centerY, sum, weights, near, limits);
    neighbor(uv - vec2(0.0, stepUV.y), vec2(0.0, -1.0), 2.0, centerY, sum, weights, near, limits);
    neighbor(uv + stepUV, vec2(1.0, 1.0), 1.0, centerY, sum, weights, near, limits);
    neighbor(uv - stepUV, vec2(-1.0, -1.0), 1.0, centerY, sum, weights, near, limits);
    neighbor(uv + vec2(stepUV.x, -stepUV.y), vec2(1.0, -1.0), 1.0, centerY, sum, weights, near, limits);
    neighbor(uv + vec2(-stepUV.x, stepUV.y), vec2(-1.0, 1.0), 1.0, centerY, sum, weights, near, limits);
    near.x /= 16.0;
    // Eight additional reads give the coarser detail band; center is reused.
    vec2 farStep = stepUV * 2.0;
    vec3 far = vec3(centerY * 4.0, 0.0, 0.0);
    distantNeighbor(uv + vec2(farStep.x, 0.0), vec2(1.0, 0.0), 2.0, far);
    distantNeighbor(uv - vec2(farStep.x, 0.0), vec2(-1.0, 0.0), 2.0, far);
    distantNeighbor(uv + vec2(0.0, farStep.y), vec2(0.0, 1.0), 2.0, far);
    distantNeighbor(uv - vec2(0.0, farStep.y), vec2(0.0, -1.0), 2.0, far);
    distantNeighbor(uv + farStep, vec2(1.0, 1.0), 1.0, far);
    distantNeighbor(uv - farStep, vec2(-1.0, -1.0), 1.0, far);
    distantNeighbor(uv + vec2(farStep.x, -farStep.y), vec2(1.0, -1.0), 1.0, far);
    distantNeighbor(uv + vec2(-farStep.x, farStep.y), vec2(-1.0, 1.0), 1.0, far);
    far.x /= 16.0;
    float edgeProtection = 1.0 - smoothstep(${f(settings.edgeLow)}, ${f(settings.edgeHigh)}, near.w);
    vec3 color = mix(center, sum / weights, ${f(settings.smoothing)} * skin * edgeProtection);
    float fine = softThreshold(centerY - near.x, ${f(settings.detailThreshold)});
    float coarse = softThreshold(near.x - far.x, ${f(settings.coarseDetailThreshold)});
    float boost = clamp(fine * ${f(settings.sharpness)} + coarse * ${f(settings.coarseSharpness)},
      -${f(settings.maxDetailBoost)}, ${f(settings.maxDetailBoost)});
    float gradient = max(max(abs(near.y), abs(near.z)), max(abs(far.y), abs(far.z)) * 0.5);
    float structure = smoothstep(${f(settings.structureLow)}, ${f(settings.structureHigh)}, gradient);
    float toneProtection = smoothstep(${f(6 / 255)}, ${f(28 / 255)}, centerY)
      * (1.0 - smoothstep(${f(225 / 255)}, ${f(250 / 255)}, centerY));
    boost *= structure * toneProtection * (1.0 - ${f(settings.skinSharpnessProtection)} * skin * edgeProtection);
    boost = clamp(centerY + boost, limits.x - ${f(settings.haloAllowance)}, limits.y + ${f(settings.haloAllowance)}) - centerY;
    color += vec3(boost);
    gl_FragColor = vec4(grade(color, skin, edgeProtection, near.x), 1.0);
  }
`;

type BeautyResources = {
  program: WebGLProgram;
  vertices: WebGLBuffer;
  video: WebGLTexture;
  position: number;
  crop: WebGLUniformLocation;
  size: WebGLUniformLocation;
};

/** A separate color shader keeps both existing monochrome presets unchanged. */
export function createKoreanBeautyPreviewRenderer(canvas: HTMLCanvasElement): PhotoPreviewRenderer | null {
  let context: WebGLRenderingContext | null;
  try {
    context = canvas.getContext("webgl", {
      alpha: false,
      antialias: false,
      depth: false,
      stencil: false,
      preserveDrawingBuffer: false,
      powerPreference: "low-power",
    });
  } catch { return null; }
  if (!context) return null;
  const gl = context;
  let destroyed = false;
  let resolutionScale = 1;
  let resources: BeautyResources | null = null;

  function initialize(): BeautyResources | null {
    const shaders: WebGLShader[] = [];
    let program: WebGLProgram | null = null;
    let vertices: WebGLBuffer | null = null;
    let video: WebGLTexture | null = null;
    try {
      for (const [kind, source] of [[gl.VERTEX_SHADER, vertexSource], [gl.FRAGMENT_SHADER, fragmentSource]] as const) {
        const shader = gl.createShader(kind);
        if (!shader) throw new Error("Beauty preview shader unavailable");
        shaders.push(shader);
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error("Beauty preview shader compilation failed");
      }
      program = gl.createProgram();
      vertices = gl.createBuffer();
      video = gl.createTexture();
      if (!program || !vertices || !video) throw new Error("Beauty preview resources unavailable");
      shaders.forEach((shader) => gl.attachShader(program!, shader));
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw new Error("Beauty preview program linking failed");
      gl.useProgram(program);
      const position = gl.getAttribLocation(program, "a_position");
      if (position < 0) throw new Error("Beauty preview position unavailable");
      gl.bindBuffer(gl.ARRAY_BUFFER, vertices);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 1, -1, -1, 1, 1, 1]), gl.STATIC_DRAW);
      gl.enableVertexAttribArray(position);
      gl.vertexAttribPointer(position, 2, gl.FLOAT, false, 0, 0);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, video);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array([0, 0, 0, 255]));
      const location = (name: string) => {
        const result = gl.getUniformLocation(program!, name);
        if (result === null) throw new Error(`Beauty preview uniform ${name} unavailable`);
        return result;
      };
      gl.uniform1i(location("u_video"), 0);
      gl.disable(gl.DEPTH_TEST);
      gl.disable(gl.BLEND);
      gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
      return { program, vertices, video, position, crop: location("u_crop"), size: location("u_size") };
    } catch {
      gl.useProgram(null);
      if (video) gl.deleteTexture(video);
      if (vertices) gl.deleteBuffer(vertices);
      if (program) gl.deleteProgram(program);
      return null;
    } finally {
      shaders.forEach((shader) => gl.deleteShader(shader));
    }
  }

  function release() {
    if (!resources) return;
    gl.useProgram(null);
    gl.disableVertexAttribArray(resources.position);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);
    gl.deleteTexture(resources.video);
    gl.deleteBuffer(resources.vertices);
    gl.deleteProgram(resources.program);
    resources = null;
  }
  function lost(event: Event) {
    event.preventDefault();
    canvas.dataset.ready = "false";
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
    setQuality(scale) { resolutionScale = Math.max(.6, Math.min(1, scale)); },
    render(video) {
      if (destroyed || !resources || gl.isContextLost() || video.readyState < 2 || !video.videoWidth || !video.videoHeight) return false;
      try {
        // Live color is sized to CSS pixels, not high-DPI screen density. Captures remain full size.
        const displayWidth = Math.min(720, Math.max(384, canvas.clientWidth || 640));
        const targetWidth = Math.max(320, Math.ceil(displayWidth * resolutionScale / 4) * 4);
        const geometry = getCaptureGeometry(video.videoWidth, video.videoHeight, targetWidth, targetWidth * 3 / 4);
        if (canvas.width !== geometry.width || canvas.height !== geometry.height) {
          canvas.width = geometry.width;
          canvas.height = geometry.height;
        }
        gl.viewport(0, 0, canvas.width, canvas.height);
        gl.useProgram(resources.program);
        gl.bindBuffer(gl.ARRAY_BUFFER, resources.vertices);
        gl.enableVertexAttribArray(resources.position);
        gl.vertexAttribPointer(resources.position, 2, gl.FLOAT, false, 0, 0);
        gl.uniform4f(resources.crop, geometry.sourceX / video.videoWidth, geometry.sourceY / video.videoHeight,
          geometry.sourceWidth / video.videoWidth, geometry.sourceHeight / video.videoHeight);
        gl.uniform2f(resources.size, canvas.width, canvas.height);
        gl.activeTexture(gl.TEXTURE0);
        gl.bindTexture(gl.TEXTURE_2D, resources.video);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, video);
        gl.drawArrays(gl.TRIANGLE_STRIP, 0, 4);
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
