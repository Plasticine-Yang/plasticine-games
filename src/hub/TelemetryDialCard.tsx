import { useEffect, useRef } from 'react';
import { WHEEL_SPECS } from '../games/rolly-wheel/levels';
import type { WheelId } from '../games/rolly-wheel/types';

const DIAL_ARC_LEN = Math.PI * 86; // ~270.18
const MIN_SPEED = 13.5;
const MAX_SPEED = 20.0;

const WHEEL_BADGE_LABELS: Record<WheelId, string> = {
  rolly_cheese: '奶酪轮',
  donut: '甜甜圈',
  cookie_tin: '饼干盒盖',
  bottle_cap: '汽水瓶盖',
  red_wax_cheese: '红蜡轮',
};

function speedToNorm(speed: number): number {
  return Math.max(0.08, Math.min(0.95, (speed - MIN_SPEED) / (MAX_SPEED - MIN_SPEED)));
}

interface TelemetryDialCardProps {
  wheelId: WheelId;
  totalCleared: number;
  totalFalls: number;
  onCycleWheel: () => void;
}

export function TelemetryDialCard({
  wheelId,
  totalCleared,
  totalFalls,
  onCycleWheel,
}: TelemetryDialCardProps) {
  const spec = WHEEL_SPECS[wheelId];
  const targetSpeed = spec.maxSpeed;

  const currentSpeedRef = useRef<number>(targetSpeed);
  const rafRef = useRef<number>(0);
  const needleRef = useRef<SVGGElement | null>(null);
  const arcRef = useRef<SVGPathElement | null>(null);
  const readoutRef = useRef<SVGTextElement | null>(null);
  const listReadoutRef = useRef<HTMLSpanElement | null>(null);

  useEffect(() => {
    const applyVisuals = (speed: number) => {
      const norm = speedToNorm(speed);
      const deg = (norm - 0.5) * 156;
      const offset = DIAL_ARC_LEN * (1 - norm);
      const text = `${speed.toFixed(1)} m/s`;

      if (needleRef.current) {
        needleRef.current.style.transform = `rotate(${deg.toFixed(2)}deg)`;
      }
      if (arcRef.current) {
        arcRef.current.setAttribute('stroke-dashoffset', offset.toFixed(2));
      }
      if (readoutRef.current) {
        readoutRef.current.textContent = text;
      }
      if (listReadoutRef.current) {
        listReadoutRef.current.textContent = text;
      }
    };

    const reducedMotion =
      typeof window !== 'undefined' &&
      window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

    if (rafRef.current) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = 0;
    }

    const from = currentSpeedRef.current;
    if (reducedMotion || Math.abs(targetSpeed - from) < 0.02) {
      currentSpeedRef.current = targetSpeed;
      applyVisuals(targetSpeed);
      return;
    }

    const duration = 420;
    const start = performance.now();
    const step = (now: number) => {
      const p = Math.min(1, (now - start) / duration);
      const eased = 1 - Math.pow(1 - p, 3);
      const value = from + (targetSpeed - from) * eased;
      currentSpeedRef.current = value;
      applyVisuals(value);
      if (p < 1) {
        rafRef.current = requestAnimationFrame(step);
      } else {
        currentSpeedRef.current = targetSpeed;
        applyVisuals(targetSpeed);
        rafRef.current = 0;
      }
    };
    rafRef.current = requestAnimationFrame(step);

    return () => {
      if (rafRef.current) {
        cancelAnimationFrame(rafRef.current);
        rafRef.current = 0;
      }
    };
  }, [targetSpeed]);

  const initialNorm = speedToNorm(targetSpeed);
  const initialDeg = (initialNorm - 0.5) * 156;
  const initialOffset = DIAL_ARC_LEN * (1 - initialNorm);

  return (
    <article className="yh-card yh-catalog-item is-dial" data-card-id="telemetry-dial">
      <div className="yh-item-head">
        <div className="yh-dial-head-left">
          <h2 className="yh-item-title">座驾极速仪表</h2>
          <span className="yh-pill-status">{WHEEL_BADGE_LABELS[wheelId]}</span>
        </div>
        <div className="yh-dial-head-right">
          <span ref={listReadoutRef} className="yh-dial-list-readout yh-tabular">
            {targetSpeed.toFixed(1)} m/s
          </span>
          <button
            type="button"
            className="yh-dial-cycle-btn"
            onClick={onCycleWheel}
            aria-label="切换下一个座驾预览极速"
          >
            + 换座驾
          </button>
        </div>
      </div>

      <div className="yh-dial-wrap">
        <svg
          className="yh-dial-svg"
          viewBox="0 0 220 112"
          aria-label={`当前座驾 ${spec.name} 极速 ${targetSpeed.toFixed(1)} 米每秒`}
        >
          <path
            d="M24 102 A86 86 0 0 1 196 102"
            fill="none"
            className="yh-svg-border-stroke"
            strokeOpacity="0.55"
            strokeWidth="18"
            strokeLinecap="round"
          />
          <path
            d="M78 24 A86 86 0 0 1 142 24"
            fill="none"
            className="yh-svg-sprout-stroke"
            strokeOpacity="0.28"
            strokeWidth="18"
          />
          <path
            ref={arcRef}
            d="M24 102 A86 86 0 0 1 196 102"
            fill="none"
            className="yh-svg-sprout-stroke"
            strokeWidth="18"
            strokeLinecap="round"
            strokeDasharray={DIAL_ARC_LEN.toFixed(2)}
            strokeDashoffset={initialOffset.toFixed(2)}
          />
          <g
            className="yh-svg-muted-stroke"
            strokeOpacity="0.55"
            strokeWidth="1.5"
            strokeLinecap="round"
          >
            <line x1="39" y1="74" x2="46" y2="77" />
            <line x1="56" y1="48" x2="62" y2="53" />
            <line x1="82" y1="29" x2="86" y2="36" />
            <line x1="110" y1="22" x2="110" y2="30" />
            <line x1="138" y1="29" x2="134" y2="36" />
            <line x1="164" y1="48" x2="158" y2="53" />
            <line x1="181" y1="74" x2="174" y2="77" />
          </g>
          <g
            ref={needleRef}
            className="yh-dial-needle"
            style={{ transform: `rotate(${initialDeg.toFixed(2)}deg)` }}
          >
            <line
              x1="110"
              y1="102"
              x2="110"
              y2="28"
              className="yh-svg-accent-stroke"
              strokeWidth="3"
              strokeLinecap="round"
            />
            <circle cx="110" cy="102" r="7" className="yh-svg-accent-fill" />
          </g>
          <rect x="60" y="76" width="100" height="32" rx="16" className="yh-svg-accent-fill" />
          <text
            ref={readoutRef}
            x="110"
            y="96.5"
            textAnchor="middle"
            className="yh-svg-accent-ink-fill yh-tabular"
            fontSize="13.5"
            fontWeight="700"
          >
            {targetSpeed.toFixed(1)} m/s
          </text>
        </svg>
      </div>

      <p className="yh-dial-desc">{spec.description}</p>

      <div className="yh-dial-meta yh-tabular">
        已通关 {totalCleared}/5 关 · 坠落 {totalFalls} 次 · 贴墙抓地 ×{spec.wallGrip.toFixed(2)}
      </div>
    </article>
  );
}
