const bulbs = [
  { x: 17, y: 20, angle: 28, color: "red" },
  { x: 61, y: 37, angle: 18, color: "warm" },
  { x: 106, y: 47, angle: 9, color: "green" },
  { x: 152, y: 50, angle: 0, color: "warm" },
  { x: 198, y: 47, angle: -9, color: "red" },
  { x: 243, y: 37, angle: -18, color: "warm" },
  { x: 287, y: 20, angle: -28, color: "green" },
];

export function FestiveLights() {
  return (
    <svg className="festive-lights" viewBox="0 0 304 84" width="304" height="84" fill="none" aria-hidden="true" focusable="false">
      <path className="festive-wire" d="M2 12C80 63 224 63 302 12" />
      {bulbs.map(({ x, y, angle, color }) => (
        <g key={x} transform={`translate(${x} ${y}) rotate(${angle})`}>
          <path className="festive-socket" d="M-3 0h6v6h-6z" />
          <ellipse className={`festive-bulb festive-bulb--${color}`} cy="13" rx="5.5" ry="9" />
          <path className="festive-bulb-reflection" d="M-2 10v4" />
        </g>
      ))}
    </svg>
  );
}
