import { Zlib } from "fflate";

const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  for (let bit = 0; bit < 8; bit++) value = value & 1 ? 0xedb88320 ^ (value >>> 1) : value >>> 1;
  return value >>> 0;
});

function pngChunk(type: string, data: Uint8Array) {
  const chunk = new Uint8Array(data.length + 12), view = new DataView(chunk.buffer);
  view.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) chunk[4 + i] = type.charCodeAt(i);
  chunk.set(data, 8);
  let crc = 0xffffffff;
  for (let i = 4; i < chunk.length - 4; i++) crc = crcTable[(crc ^ chunk[i]) & 255] ^ (crc >>> 8);
  view.setUint32(chunk.length - 4, (crc ^ 0xffffffff) >>> 0);
  return chunk;
}

function checkAbort(signal?: AbortSignal) {
  if (signal?.aborted) throw new DOMException("Đã dừng ghép ảnh.", "AbortError");
}

async function loadImage(src: string, signal?: AbortSignal): Promise<HTMLImageElement> {
  checkAbort(signal);
  const image = new Image();
  const loaded = new Promise<void>((resolve, reject) => {
    const abort = () => { image.src = ""; reject(new DOMException("Đã dừng ghép ảnh.", "AbortError")); };
    signal?.addEventListener("abort", abort, { once: true });
    const cleanup = () => signal?.removeEventListener("abort", abort);
    image.onload = () => { cleanup(); resolve(); };
    image.onerror = () => { cleanup(); reject(new Error("Có ảnh chưa đọc được. Ảnh đã chụp vẫn được giữ, bạn hãy thử ghép lại.")); };
  });
  image.src = src;
  await loaded;
  if (!image.naturalWidth || !image.naturalHeight) throw new Error("Ảnh chưa có dữ liệu để ghép.");
  return image;
}

function localSource(node: Element) {
  const src = node.getAttribute("href") || node.getAttributeNS("http://www.w3.org/1999/xlink", "href") || "";
  if (!/^data:image\/(png|webp);base64,/.test(src)) throw new Error("Chỉ ghép ảnh PNG/WebP đã tải trên thiết bị.");
  return src;
}

/** Flatten raster cells explicitly. SVG is used only for vector artwork, never for nested photos. */
export async function rasterizeStrip(svg: string, width: number, height: number, signal?: AbortSignal): Promise<Blob> {
  checkAbort(signal);
  const document = new DOMParser().parseFromString(svg, "image/svg+xml");
  if (document.querySelector("parsererror")) throw new Error("Chưa đọc được khung ảnh.");
  const root = document.documentElement;
  const viewBox = (root.getAttribute("viewBox") || "").split(/\s+/).map(Number);
  if (viewBox.length !== 4 || viewBox.some((n) => !Number.isFinite(n)) || viewBox[2] <= 0 || viewBox[3] <= 0) throw new Error("Khung ảnh chưa có kích thước hợp lệ.");
  const imageNodes = [...root.querySelectorAll("image")].filter((node) => !node.closest("defs"));
  if (imageNodes.length !== 4 && imageNodes.length !== 8) throw new Error("Cần đủ ảnh trước khi ghép khung.");
  const children = [...root.children];
  let lastPhoto: Element = imageNodes.at(-1)!;
  while (lastPhoto.parentElement !== root) lastPhoto = lastPhoto.parentElement!;
  const boundary = children.indexOf(lastPhoto);
  const background = root.cloneNode(true) as Element;
  [...background.children].forEach((node, index) => { if (index > boundary && node.localName !== "defs") node.remove(); });
  [...background.querySelectorAll("image")].filter((node) => !node.closest("defs")).forEach((node) => node.remove());
  const foreground = root.cloneNode(true) as Element;
  [...foreground.children].forEach((node, index) => { if (index <= boundary && node.localName !== "defs") node.remove(); });

  const decoded: HTMLImageElement[] = [];
  const canvas = globalThis.document.createElement("canvas");
  const scaleX = width / viewBox[2], scaleY = height / viewBox[3];
  const bleed = 64, bandHeight = 512;
  try {
    const photos = [];
    // Decode serially to avoid simultaneous high-resolution image decode spikes on phones.
    for (const node of imageNodes) {
      const image = await loadImage(localSource(node), signal); decoded.push(image);
      photos.push({ image, x: Number(node.getAttribute("x")), y: Number(node.getAttribute("y")),
        width: Number(node.getAttribute("width")), height: Number(node.getAttribute("height")),
        stretch: node.getAttribute("preserveAspectRatio") === "none" });
    }
    const papers = [];
    for (const pattern of [...background.querySelectorAll("defs pattern")]) {
      const node = pattern.querySelector("image");
      if (!node) continue;
      const image = await loadImage(localSource(node), signal); decoded.push(image);
      const id = pattern.getAttribute("id");
      for (const rect of [...background.querySelectorAll("rect")].filter((rect) => rect.getAttribute("fill") === `url(#${id})`)) {
        papers.push({ image, x: Number(rect.getAttribute("x") || 0), y: Number(rect.getAttribute("y") || 0),
          width: Number(rect.getAttribute("width")), height: Number(rect.getAttribute("height")) });
        rect.remove();
      }
      pattern.remove();
    }
    // Foreground has only vector decoration; remove unused raster pattern definitions too.
    foreground.querySelectorAll("defs pattern").forEach((node) => node.remove());
    const serializer = new XMLSerializer();
    const vectorLayer = async (layer: Element, top: number, rows: number) => {
      if (![...layer.children].some((node) => node.localName !== "defs")) return null;
      layer.setAttribute("width", String(width)); layer.setAttribute("height", String(rows));
      layer.setAttribute("viewBox", `0 ${(top - bleed) / scaleY} ${viewBox[2]} ${rows / scaleY}`);
      const source = new Blob([serializer.serializeToString(layer)], { type: "image/svg+xml;charset=utf-8" });
      const url = URL.createObjectURL(source);
      try { return await loadImage(url, signal); } finally { URL.revokeObjectURL(url); }
    };

    const header = new Uint8Array(13), headerView = new DataView(header.buffer);
    headerView.setUint32(0, width); headerView.setUint32(4, height); header[8] = 8; header[9] = 6;
    const chunks: BlobPart[] = [new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10]), pngChunk("IHDR", header), pngChunk("sRGB", new Uint8Array([0]))];
    const zlib = new Zlib({ level: 3 }, (data) => { if (data.length) chunks.push(pngChunk("IDAT", data)); });
    for (let top = 0; top < height; top += bandHeight) {
      checkAbort(signal);
      const rows = Math.min(bandHeight, height - top), fullRows = rows + bleed * 2;
      canvas.width = width; canvas.height = fullRows;
      const context = canvas.getContext("2d", { willReadFrequently: true });
      if (!context) throw new Error("Thiết bị chưa đủ bộ nhớ ghép ảnh. Ảnh gốc vẫn được giữ lại.");
      context.imageSmoothingEnabled = true; context.imageSmoothingQuality = "high";
      context.setTransform(scaleX, 0, 0, scaleY, 0, bleed - top);
      for (const paper of papers) {
        const pattern = context.createPattern(paper.image, "repeat");
        if (!pattern) throw new Error("Chưa đọc được nền khung ảnh.");
        context.fillStyle = pattern; context.fillRect(paper.x, paper.y, paper.width, paper.height);
      }
      context.resetTransform();
      const back = await vectorLayer(background, top, fullRows);
      if (back) { context.drawImage(back, 0, 0); back.src = ""; }
      context.setTransform(scaleX, 0, 0, scaleY, 0, bleed - top);
      for (const photo of photos) {
        if ((photo.y + photo.height) * scaleY < top - bleed || photo.y * scaleY > top + rows + bleed) continue;
        const { image, x, y, width: w, height: h } = photo;
        if (photo.stretch) context.drawImage(image, x, y, w, h);
        else {
          const cropWidth = Math.min(image.naturalWidth, image.naturalHeight * w / h);
          const cropHeight = Math.min(image.naturalHeight, image.naturalWidth * h / w);
          context.drawImage(image, (image.naturalWidth - cropWidth) / 2, (image.naturalHeight - cropHeight) / 2, cropWidth, cropHeight, x, y, w, h);
        }
      }
      context.resetTransform();
      const front = await vectorLayer(foreground, top, fullRows);
      if (front) { context.drawImage(front, 0, 0); front.src = ""; }
      const pixels = context.getImageData(0, bleed, width, rows).data;
      const stride = width * 4, filtered = new Uint8Array((stride + 1) * rows);
      for (let row = 0; row < rows; row++) {
        const output = row * (stride + 1), input = row * stride;
        filtered[output] = 1; // PNG Sub filter has no dependency on the preceding band.
        for (let x = 0; x < stride; x++) filtered[output + 1 + x] = pixels[input + x] - (x >= 4 ? pixels[input + x - 4] : 0);
      }
      zlib.push(filtered, top + rows === height);
      // Let mobile UI paint progress between small raster/compression batches.
      await new Promise<void>((resolve) => setTimeout(resolve, 0));
    }
    checkAbort(signal);
    chunks.push(pngChunk("IEND", new Uint8Array(0)));
    return new Blob(chunks, { type: "image/png" });
  } finally {
    canvas.width = canvas.height = 0;
    decoded.forEach((image) => { image.src = ""; });
  }
}
