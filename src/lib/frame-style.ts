import { BURGUNDY_TEXTURE_DATA_URL } from "../generated/frame-texture";
import { IVORY_TEXTURE_DATA_URL } from "../generated/ivory-frame-texture";

export type FrameId = "frame-1" | "frame-2" | "frame-3";

export const DEFAULT_FRAME_ID = "frame-1" satisfies FrameId;

export const FRAME_OPTIONS = [
  { id: "frame-1", label: "Frame 1", description: "Khung Giáng sinh" },
  { id: "frame-2", label: "Frame 2", description: "Khung giấy trắng ngà" },
  { id: "frame-3", label: "Frame 3", description: "Khung đỏ burgundy" },
] as const;

type PhotoSlot = { x: number; y: number; width: number; height: number };

function paperStar(x: number, y: number, radius: number, color: string): string {
  const inset = radius * .24;
  return `<path d="M${x} ${y - radius}l${inset} ${radius - inset} ${radius - inset} ${inset}-${radius - inset} ${inset}-${inset} ${radius - inset}-${inset}-${radius - inset}-${radius - inset}-${inset} ${radius - inset}-${inset}Z" fill="${color}"/>`;
}

/** Embedded paper and margin-only ornament are shared by preview, PNG and print. */
export function renderFrameBackground(frameId: Exclude<FrameId, "frame-1">, width: number, height: number, photoSlots: readonly PhotoSlot[]): string {
  if (frameId === "frame-2") {
    const center = width / 2;
    // An extra 12 SVG units of clear paper surrounds every photo and meme cell.
    const exclusions = photoSlots.map(({ x, y, width: slotWidth, height: slotHeight }) =>
      `<rect x="${x - 12}" y="${y - 12}" width="${slotWidth + 24}" height="${slotHeight + 24}" fill="black"/>`,
    ).join("");
    return `<defs>
      <pattern id="ivory-paper" width="1024" height="1024" patternUnits="userSpaceOnUse"><image href="${IVORY_TEXTURE_DATA_URL}" width="1024" height="1024"/></pattern>
      <mask id="ivory-decoration-mask" maskUnits="userSpaceOnUse" x="0" y="0" width="${width}" height="${height}"><rect width="${width}" height="${height}" fill="white"/>${exclusions}</mask>
    </defs>
    <rect width="${width}" height="${height}" fill="url(#ivory-paper)"/>
    <g mask="url(#ivory-decoration-mask)">
      <rect x="12" y="12" width="${width - 24}" height="${height - 24}" rx="3" fill="none" stroke="#ccb7af" stroke-width="2" opacity=".7"/>
      ${paperStar(center, 30, 8, "#c1a197")}
      <g fill="#bbad91"><circle cx="${center - 22}" cy="30" r="2"/><circle cx="${center + 22}" cy="30" r="2"/></g>
      ${paperStar(center, height - 70, 14, "#c1a197")}
      ${paperStar(center - 32, height - 63, 6, "#bbad91")}${paperStar(center + 32, height - 63, 6, "#bbad91")}
      <path d="M${center - 105} ${height - 63}h45m120 0h45" fill="none" stroke="#c1a197" stroke-width="2"/>
    </g>`;
  }
  return `<defs><pattern id="burgundy-paper" width="1024" height="1024" patternUnits="userSpaceOnUse"><image href="${BURGUNDY_TEXTURE_DATA_URL}" width="1024" height="1024"/></pattern></defs><rect width="${width}" height="${height}" fill="url(#burgundy-paper)"/>`;
}
