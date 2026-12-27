import { useId, useRef } from 'react';

export interface CheeseChargeRingProps {
  charge: number;
  x: number;
  y: number;
  visible: boolean;
}

interface CheeseHole {
  cx: number;
  cy: number;
  rx: number;
  ry: number;
  rot: number;
}

// 12 organic Swiss cheese holes balanced across all 4 quadrants.
// Q1 (12:00–2:30) includes two crisp holes so even a ~20% wedge reads unmistakably as Swiss cheese.
const CHEESE_HOLES: readonly CheeseHole[] = [
  // Q1 (upper-right: 12:00–3:00)
  { cx: 56, cy: 27, rx: 3.2, ry: 2.5, rot: -18 },
  { cx: 69, cy: 36, rx: 4.9, ry: 3.9, rot: 24 },
  { cx: 79, cy: 46, rx: 2.6, ry: 2.2, rot: 8 },
  // Q2 (lower-right: 3:00–6:00)
  { cx: 73, cy: 61, rx: 4.4, ry: 3.5, rot: -22 },
  { cx: 61, cy: 74, rx: 3.7, ry: 3.0, rot: 14 },
  { cx: 56, cy: 56, rx: 2.8, ry: 2.4, rot: -10 },
  // Q3 (lower-left: 6:00–9:00)
  { cx: 43, cy: 76, rx: 4.6, ry: 3.6, rot: -14 },
  { cx: 30, cy: 64, rx: 3.3, ry: 2.6, rot: 30 },
  { cx: 38, cy: 55, rx: 2.9, ry: 2.4, rot: -25 },
  // Q4 (upper-left: 9:00–12:00)
  { cx: 24, cy: 46, rx: 4.0, ry: 3.3, rot: 18 },
  { cx: 31, cy: 31, rx: 4.7, ry: 3.7, rot: -28 },
  { cx: 45, cy: 39, rx: 3.0, ry: 2.4, rot: 12 },
];

const CX = 50;
const CY = 50;
const WHEEL_R = 46;
const CLIP_R = 47.5;
const INNER_R = 39.5;

function getPieSliceGeometry(fraction: number) {
  const clamped = Math.min(1, Math.max(0, fraction));
  const angle = clamped * Math.PI * 2;
  const endX = CX + Math.sin(angle) * CLIP_R;
  const endY = CY - Math.cos(angle) * CLIP_R;
  const largeArc = clamped > 0.5 ? 1 : 0;
  return {
    clamped,
    endX,
    endY,
    path: `M ${CX} ${CY} L ${CX} ${CY - CLIP_R} A ${CLIP_R} ${CLIP_R} 0 ${largeArc} 1 ${endX} ${endY} Z`,
  };
}

export function CheeseChargeRing({ charge, x, y, visible }: CheeseChargeRingProps) {
  const rawId = useId();
  const uid = rawId.replace(/:/g, '');
  const clipId = `cheese-clip-${uid}`;
  const rindGradId = `cheese-rind-${uid}`;
  const faceGradId = `cheese-face-${uid}`;
  const sheenGradId = `cheese-sheen-${uid}`;
  const holeGradId = `cheese-hole-${uid}`;

  const lastChargeRef = useRef(0);
  const clampedCharge = Math.min(1, Math.max(0, Number.isFinite(charge) ? charge : 0));
  const isActive = visible && clampedCharge > 0.005;

  if (isActive) {
    lastChargeRef.current = clampedCharge;
  }

  const displayCharge = isActive ? clampedCharge : lastChargeRef.current;
  const isFull = isActive && clampedCharge >= 0.97;
  const isFullCircle = displayCharge >= 0.995;
  const pie = getPieSliceGeometry(displayCharge);

  const safeX = Number.isFinite(x) ? x : 0;
  const safeY = Number.isFinite(y) ? y : 0;

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute z-30 select-none"
      style={{
        left: `clamp(52px, ${safeX}px, calc(100% - 52px))`,
        top: `clamp(52px, ${safeY}px, calc(100% - 52px))`,
        transform: 'translate(-50%, -50%)',
        opacity: isActive ? 1 : 0,
        transition: 'opacity 110ms ease-out',
      }}
    >
      <div
        className={isFull ? 'animate-cheese-full-pulse' : undefined}
        style={
          isFull
            ? undefined
            : {
                transform: isActive ? 'scale(1)' : 'scale(0.82)',
                filter: 'drop-shadow(0 3px 10px rgba(28, 22, 16, 0.34))',
                transition: 'transform 120ms cubic-bezier(0.22, 1, 0.36, 1)',
              }
        }
      >
        <svg
          width="76"
          height="76"
          viewBox="0 0 100 100"
          className="block h-[76px] w-[76px] overflow-visible"
        >
          <defs>
            <clipPath id={clipId}>
              {isFullCircle ? (
                <circle cx={CX} cy={CY} r={CLIP_R} />
              ) : displayCharge > 0.005 ? (
                <path d={pie.path} />
              ) : null}
            </clipPath>

            <radialGradient id={rindGradId} cx="46%" cy="42%" r="58%">
              <stop offset="0%" stopColor="#f0a828" />
              <stop offset="76%" stopColor="#e89c24" />
              <stop offset="93%" stopColor="#dc8a1c" />
              <stop offset="100%" stopColor="#b96b10" />
            </radialGradient>

            <radialGradient id={faceGradId} cx="40%" cy="35%" r="68%">
              <stop offset="0%" stopColor="#fde46d" />
              <stop offset="56%" stopColor="#fbd045" />
              <stop offset="100%" stopColor="#f2b92a" />
            </radialGradient>

            <radialGradient id={sheenGradId} cx="34%" cy="28%" r="52%">
              <stop offset="0%" stopColor="#fff9d2" stopOpacity="0.48" />
              <stop offset="65%" stopColor="#fff5b8" stopOpacity="0.12" />
              <stop offset="100%" stopColor="#fde46d" stopOpacity="0" />
            </radialGradient>

            <radialGradient id={holeGradId} cx="34%" cy="30%" r="72%">
              <stop offset="0%" stopColor="#9f580c" />
              <stop offset="58%" stopColor="#b96c12" />
              <stop offset="100%" stopColor="#c47614" />
            </radialGradient>
          </defs>

          {/* Warm translucent charcoal backing disc */}
          <circle cx={CX} cy={CY} r={WHEEL_R} fill="rgba(78, 72, 66, 0.72)" />

          {/* Clockwise Swiss cheese wheel fill starting from 12 o'clock */}
          {displayCharge > 0.005 && (
            <g clipPath={`url(#${clipId})`}>
              {/* Outer waxed golden-orange cheese rind */}
              <circle
                cx={CX}
                cy={CY}
                r={WHEEL_R}
                fill={`url(#${rindGradId})`}
                stroke="#b96b10"
                strokeWidth="1.2"
              />

              {/* Creamy buttery-golden Swiss cheese interior */}
              <circle
                cx={CX}
                cy={CY}
                r={INNER_R}
                fill={`url(#${faceGradId})`}
                stroke="#c97d16"
                strokeOpacity="0.34"
                strokeWidth="1.2"
              />

              {/* Soft warm upper-left sheen */}
              <circle cx={CX} cy={CY} r={INNER_R} fill={`url(#${sheenGradId})`} />

              {/* Organic recessed Swiss cheese holes */}
              {CHEESE_HOLES.map((hole, idx) => (
                <g
                  key={idx}
                  transform={`translate(${hole.cx} ${hole.cy}) rotate(${hole.rot})`}
                >
                  {/* Delicate bottom-right cream highlight arc */}
                  <ellipse
                    cx="0.65"
                    cy="0.8"
                    rx={hole.rx + 0.15}
                    ry={hole.ry + 0.15}
                    fill="#fff2ab"
                    fillOpacity="0.72"
                  />
                  {/* Indented amber-brown cavity */}
                  <ellipse
                    cx="0"
                    cy="0"
                    rx={hole.rx}
                    ry={hole.ry}
                    fill={`url(#${holeGradId})`}
                  />
                  {/* Subtle deep top-left inner rim */}
                  <ellipse
                    cx="-0.25"
                    cy="-0.3"
                    rx={Math.max(0.8, hole.rx - 0.55)}
                    ry={Math.max(0.6, hole.ry - 0.45)}
                    fill="none"
                    stroke="#7f4207"
                    strokeOpacity="0.32"
                    strokeWidth="0.65"
                  />
                </g>
              ))}

              {/* Crisp subtle radial cut edges while filling */}
              {!isFullCircle && (
                <>
                  <line
                    x1={CX}
                    y1={CY}
                    x2={CX}
                    y2={CY - WHEEL_R}
                    stroke="#fff5c2"
                    strokeOpacity="0.45"
                    strokeWidth="0.9"
                  />
                  <line
                    x1={CX}
                    y1={CY}
                    x2={pie.endX}
                    y2={pie.endY}
                    stroke="#fff5c2"
                    strokeOpacity="0.55"
                    strokeWidth="1"
                  />
                </>
              )}
            </g>
          )}
        </svg>
      </div>
    </div>
  );
}

export default CheeseChargeRing;
