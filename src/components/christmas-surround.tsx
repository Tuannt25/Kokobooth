import Image from "next/image";
import type { CSSProperties } from "react";

const marginSnow = [
  ["left", 682, 118, 23], ["left", 630, 205, 10],
  ["left", 716, 286, 16], ["left", 654, 365, 25],
  ["left", 698, 453, 11], ["left", 624, 528, 17],
  ["left", 672, 617, 22], ["left", 716, 702, 9],
  ["left", 635, 778, 14], ["left", 690, 838, 20],
  ["right", 690, 134, 16], ["right", 634, 215, 24],
  ["right", 716, 297, 10], ["right", 660, 365, 18],
  ["right", 700, 454, 26], ["right", 628, 535, 11],
  ["right", 714, 620, 15], ["right", 646, 718, 9],
  ["right", 690, 814, 21], ["right", 624, 858, 12],
] as const;

const middleSnow = [
  [34, 84, 14], [69, 146, 9], [47, 220, 22], [72, 296, 12],
  [30, 378, 17], [62, 449, 9], [43, 523, 21], [72, 590, 12],
] as const;

function Snowflake({ className = "", style }: { className?: string; style: CSSProperties }) {
  return (
    <svg className={`christmas-snowflake ${className}`} style={style} viewBox="0 0 24 24" width="24" height="24" focusable="false">
      <use href="#christmas-snowflake" />
    </svg>
  );
}

export function CameraSanta() {
  return (
    <Image
      className="camera-santa"
      src="/decor/vintage-santa-corner.png"
      alt=""
      aria-hidden="true"
      width={1536}
      height={1024}
      sizes="(max-width: 640px) 88px, 104px"
      draggable={false}
    />
  );
}

export function ChristmasSnow({ betweenSections = false }: { betweenSections?: boolean }) {
  const flakes = betweenSections ? [[36, 5, 12], [54, 13, 19], [72, 2, 9]] : middleSnow;
  return (
    <div className={betweenSections ? "section-snow" : "workbench-snow"} aria-hidden="true">
      {flakes.map(([x, y, size], index) => (
        <Snowflake key={index} style={{ "--snow-left": `${x}%`, "--snow-size": `${size}px`, top: y, transform: `translateX(-50%) rotate(${index % 2 ? -12 : 16}deg)` } as CSSProperties} />
      ))}
    </div>
  );
}

export function ChristmasSurround() {
  return (
    <div className="christmas-surround" aria-hidden="true">
      <Image
        className="christmas-illustration christmas-woodland"
        src="/decor/vintage-reindeer-tree.png"
        alt=""
        width={1024}
        height={1536}
        sizes="(max-width: 79.99rem) 70px, 170px"
        draggable={false}
      />
      <svg className="christmas-snow" width="0" height="0" focusable="false">
        <defs>
          <g id="christmas-snowflake" fill="none" stroke="currentColor" strokeWidth="1" strokeLinecap="round">
            <path d="M12 2v20M3.34 7l17.32 10M3.34 17 20.66 7M9 5l3 3 3-3M9 19l3-3 3 3M4.44 10.9l4.1-1.1-1.1-4.1M19.56 13.1l-4.1 1.1 1.1 4.1M7.44 18.3l1.1-4.1-4.1-1.1M16.56 5.7l-1.1 4.1 4.1 1.1" />
          </g>
        </defs>
      </svg>
      {marginSnow.map(([side, offset, top, size], index) => (
        <Snowflake key={index} className="margin-snowflake" style={{
          insetInlineStart: side === "left" ? `max(18px, calc(50% - ${offset}px))` : undefined,
          insetInlineEnd: side === "right" ? `max(18px, calc(50% - ${offset}px))` : undefined,
          top, width: size, height: size,
          opacity: index % 3 === 0 ? 0.66 : 0.46,
          transform: `rotate(${index % 2 ? -14 : 12}deg)`,
        }} />
      ))}
    </div>
  );
}
