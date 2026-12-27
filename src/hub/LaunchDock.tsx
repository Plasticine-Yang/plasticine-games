import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent as ReactPointerEvent,
  type MouseEvent as ReactMouseEvent,
} from 'react';
import { ArrowRight, ChevronLeft, ChevronRight, Disc3, Play } from 'lucide-react';
import { LEVELS, WHEEL_ORDER, WHEEL_SPECS } from '../games/rolly-wheel/levels';
import type { WheelId } from '../games/rolly-wheel/types';
import { formatDurationMs } from '../shared/store';
import type { LevelRecord } from '../shared/types';

const LEVEL_SHORT_NAMES = [
  '瓷盆漩涡大厅',
  '浓咖旋涡回廊',
  '烘焙坊飞墙',
  '皇家酒窖飘移',
  '主厨盛宴锅塔',
];

const WHEEL_SHORT_LABELS: Record<WheelId, string> = {
  rolly_cheese: '奶酪轮',
  donut: '甜甜圈',
  cookie_tin: '饼干盒盖',
  bottle_cap: '汽水瓶盖',
  red_wax_cheese: '红蜡轮',
};

const EASE_OUT = 'cubic-bezier(0.22, 1, 0.36, 1)';
const SPRING = 'cubic-bezier(0.34, 1.18, 0.64, 1)';

function prefersReducedMotion(): boolean {
  return (
    typeof window !== 'undefined' &&
    window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  );
}

function springPop(el: HTMLElement | null): void {
  if (!el || prefersReducedMotion() || typeof el.animate !== 'function') return;
  el.animate(
    [
      { transform: 'scale(0.92)' },
      { transform: 'scale(1.06)', offset: 0.58 },
      { transform: 'scale(1)' },
    ],
    { duration: 300, easing: SPRING }
  );
}

interface LaunchDockProps {
  selectedLevelIdx: number;
  selectedWheelId: WheelId;
  isDefaultWheel: boolean;
  rollyRecords: Record<number, LevelRecord>;
  onSelectLevel: (idx: number) => void;
  onSelectWheel: (wheelId: WheelId) => void;
  onUseDefaultWheel: () => void;
  onLaunch: () => void;
}

export function LaunchDock({
  selectedLevelIdx,
  selectedWheelId,
  isDefaultWheel,
  rollyRecords,
  onSelectLevel,
  onSelectWheel,
  onUseDefaultWheel,
  onLaunch,
}: LaunchDockProps) {
  const [ticketOpen, setTicketOpen] = useState(false);

  const stageProfileRef = useRef<HTMLDivElement | null>(null);
  const stageStatsRef = useRef<HTMLDivElement | null>(null);
  const summaryRef = useRef<HTMLDivElement | null>(null);
  const prevLevelRef = useRef<number>(selectedLevelIdx);

  const railRef = useRef<HTMLDivElement | null>(null);
  const handleRef = useRef<HTMLSpanElement | null>(null);
  const fillRef = useRef<HTMLDivElement | null>(null);
  const labelRef = useRef<HTMLSpanElement | null>(null);

  const dragSourceRef = useRef<'pointer' | 'mouse' | null>(null);
  const dragStartXRef = useRef<number>(0);
  const dragBaseOffsetRef = useRef<number>(0);
  const currentOffsetRef = useRef<number>(0);
  const snapTimerRef = useRef<number>(0);
  const ticketOpenRef = useRef<boolean>(false);

  useEffect(() => {
    ticketOpenRef.current = ticketOpen;
  }, [ticketOpen]);

  const level = LEVELS[selectedLevelIdx] ?? LEVELS[0];
  const record = rollyRecords[selectedLevelIdx];
  const wheel = WHEEL_SPECS[selectedWheelId];
  const stageNum = String(selectedLevelIdx + 1).padStart(2, '0');
  const stageShortName = LEVEL_SHORT_NAMES[selectedLevelIdx] ?? level.title;

  // Slide animation when switching selected level
  useEffect(() => {
    const prev = prevLevelRef.current;
    if (prev === selectedLevelIdx) return;
    prevLevelRef.current = selectedLevelIdx;

    if (prefersReducedMotion()) return;
    const dir = selectedLevelIdx > prev ? 1 : -1;
    const inX = dir > 0 ? 18 : -18;

    const animateSlide = (el: HTMLElement | null, dist: number, dur: number) => {
      if (!el || typeof el.animate !== 'function') return;
      el.animate(
        [
          { transform: `translateX(${dist}px)`, opacity: 0.25 },
          { transform: 'translateX(0px)', opacity: 1 },
        ],
        { duration: dur, easing: EASE_OUT }
      );
    };

    animateSlide(stageProfileRef.current, inX, 280);
    animateSlide(stageStatsRef.current, inX * 0.6, 260);
    if (summaryRef.current && typeof summaryRef.current.animate === 'function') {
      summaryRef.current.animate(
        [
          { opacity: 0.45, transform: 'translateY(4px)' },
          { opacity: 1, transform: 'translateY(0px)' },
        ],
        { duration: 220, easing: EASE_OUT }
      );
    }
  }, [selectedLevelIdx]);

  const getMaxShift = useCallback((): number => {
    const rail = railRef.current;
    if (!rail) return 1;
    return Math.max(1, rail.clientWidth - 46);
  }, []);

  const updateSliderVisual = useCallback(
    (offsetX: number): number => {
      const maxShift = getMaxShift();
      const clamped = Math.max(0, Math.min(maxShift, offsetX));
      const progress = clamped / maxShift;
      currentOffsetRef.current = clamped;

      if (handleRef.current) {
        handleRef.current.style.transform = `translateX(${clamped.toFixed(1)}px)`;
      }
      if (fillRef.current) {
        fillRef.current.style.transform = `scaleX(${progress.toFixed(4)})`;
        fillRef.current.classList.toggle('has-progress', progress > 0.01);
      }
      if (labelRef.current) {
        labelRef.current.style.opacity = String(Math.max(0, 1 - progress * 1.45).toFixed(3));
      }
      return progress;
    },
    [getMaxShift]
  );

  const resetSlider = useCallback(() => {
    if (snapTimerRef.current) {
      window.clearTimeout(snapTimerRef.current);
      snapTimerRef.current = 0;
    }
    dragSourceRef.current = null;
    currentOffsetRef.current = 0;
    if (railRef.current) {
      railRef.current.classList.remove('is-dragging', 'is-snapping');
    }
    if (handleRef.current) {
      handleRef.current.style.transform = 'translateX(0px)';
    }
    if (fillRef.current) {
      fillRef.current.style.transform = 'scaleX(0)';
      fillRef.current.classList.remove('has-progress');
    }
    if (labelRef.current) {
      labelRef.current.style.opacity = '1';
    }
  }, []);

  const finishDrag = useCallback(() => {
    if (!dragSourceRef.current) return;
    dragSourceRef.current = null;
    const rail = railRef.current;
    if (rail) rail.classList.remove('is-dragging');

    const progress = currentOffsetRef.current / getMaxShift();
    if (progress >= 0.75) {
      if (rail) rail.classList.add('is-snapping');
      updateSliderVisual(getMaxShift());
      if (snapTimerRef.current) window.clearTimeout(snapTimerRef.current);
      snapTimerRef.current = window.setTimeout(
        () => {
          if (railRef.current) railRef.current.classList.remove('is-snapping');
          setTicketOpen(true);
          snapTimerRef.current = 0;
        },
        prefersReducedMotion() ? 0 : 120
      );
    } else {
      resetSlider();
    }
  }, [getMaxShift, resetSlider, updateSliderVisual]);

  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      if (dragSourceRef.current !== 'pointer') return;
      updateSliderVisual(dragBaseOffsetRef.current + (e.clientX - dragStartXRef.current));
    };
    const onPointerUp = () => {
      if (dragSourceRef.current !== 'pointer') return;
      finishDrag();
    };
    const onPointerCancel = () => {
      if (dragSourceRef.current !== 'pointer') return;
      resetSlider();
    };
    const onMouseMove = (e: MouseEvent) => {
      if (dragSourceRef.current !== 'mouse') return;
      updateSliderVisual(dragBaseOffsetRef.current + (e.clientX - dragStartXRef.current));
    };
    const onMouseUp = () => {
      if (dragSourceRef.current !== 'mouse') return;
      finishDrag();
    };
    const onWindowBlur = () => {
      if (dragSourceRef.current) {
        resetSlider();
      }
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerCancel);
    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    window.addEventListener('blur', onWindowBlur);

    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerCancel);
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
      window.removeEventListener('blur', onWindowBlur);
      if (snapTimerRef.current) {
        window.clearTimeout(snapTimerRef.current);
      }
    };
  }, [finishDrag, resetSlider, updateSliderVisual]);

  const startDrag = (clientX: number, source: 'pointer' | 'mouse') => {
    if (ticketOpenRef.current || dragSourceRef.current) return;
    if (snapTimerRef.current) {
      window.clearTimeout(snapTimerRef.current);
      snapTimerRef.current = 0;
    }
    dragSourceRef.current = source;
    dragStartXRef.current = clientX;
    dragBaseOffsetRef.current = currentOffsetRef.current;
    if (railRef.current) {
      railRef.current.classList.remove('is-snapping');
      railRef.current.classList.add('is-dragging');
    }
  };

  const handlePointerDown = (e: ReactPointerEvent<HTMLElement>) => {
    if (e.button !== undefined && e.button !== 0) return;
    startDrag(e.clientX, 'pointer');
  };

  const handleMouseDown = (e: ReactMouseEvent<HTMLElement>) => {
    if (e.button !== 0 || dragSourceRef.current === 'pointer') return;
    startDrag(e.clientX, 'mouse');
  };

  const handleRailKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (ticketOpen) return;
      if (railRef.current) railRef.current.classList.add('is-snapping');
      updateSliderVisual(getMaxShift());
      if (snapTimerRef.current) window.clearTimeout(snapTimerRef.current);
      snapTimerRef.current = window.setTimeout(
        () => {
          if (railRef.current) railRef.current.classList.remove('is-snapping');
          setTicketOpen(true);
          snapTimerRef.current = 0;
        },
        prefersReducedMotion() ? 0 : 120
      );
    }
  };

  const handleCloseTicket = () => {
    setTicketOpen(false);
    resetSlider();
  };

  const handlePrevLevel = () => {
    const next = (selectedLevelIdx + LEVELS.length - 1) % LEVELS.length;
    onSelectLevel(next);
  };

  const handleNextLevel = () => {
    const next = (selectedLevelIdx + 1) % LEVELS.length;
    onSelectLevel(next);
  };

  return (
    <aside className="yh-dock" aria-label="快速出击面板">
      <div className={`yh-dock-form${ticketOpen ? ' is-dimmed' : ''}`}>
        <div>
          <div className="yh-dock-head">
            <h2 className="yh-dock-title">快速出击</h2>
            <span className="yh-dock-chip yh-mono">Rolly · WebGPU</span>
          </div>

          <div className="yh-stage-row">
            <div className="yh-stage-left" ref={stageProfileRef}>
              <div className="yh-stage-av">{stageNum}</div>
              <div style={{ minWidth: 0 }}>
                <div className="yh-stage-name">{stageShortName}</div>
                <div className="yh-stage-sub">{level.difficultyLabel ?? '★★★☆☆'}</div>
              </div>
            </div>
            <div className="yh-stage-arrows">
              <button
                type="button"
                className="yh-arrow-btn"
                onClick={handlePrevLevel}
                aria-label="上一关"
              >
                <ChevronLeft size={14} strokeWidth={2.4} aria-hidden="true" />
              </button>
              <button
                type="button"
                className="yh-arrow-btn"
                onClick={handleNextLevel}
                aria-label="下一关"
              >
                <ChevronRight size={14} strokeWidth={2.4} aria-hidden="true" />
              </button>
            </div>
          </div>

          <div className="yh-dock-stats" ref={stageStatsRef}>
            <span className="yh-ds-pill yh-tabular">
              最佳 {formatDurationMs(record?.bestTimeMs ?? null)}
            </span>
            <span className="yh-ds-pill yh-tabular">
              少摔 {record?.bestFalls ?? '--'}
            </span>
            <span className="yh-ds-pill yh-tabular">
              {level.collectibles.length} 块奶酪
            </span>
          </div>

          <div className="yh-dock-block">
            <div className="yh-dock-label-row">
              <span>选择关卡</span>
              <span className="yh-dock-label-hint">5 座厨房</span>
            </div>
            <div className="yh-stage-grid" role="group" aria-label="选择关卡">
              {LEVELS.map((lvl, idx) => {
                const active = idx === selectedLevelIdx;
                return (
                  <button
                    key={lvl.id}
                    type="button"
                    aria-pressed={active}
                    aria-label={`选择第 ${idx + 1} 关 ${LEVEL_SHORT_NAMES[idx]}`}
                    className={`yh-stage-num-btn${active ? ' is-active' : ''}`}
                    onClick={(e) => {
                      onSelectLevel(idx);
                      springPop(e.currentTarget);
                    }}
                  >
                    {String(idx + 1).padStart(2, '0')}
                  </button>
                );
              })}
            </div>
          </div>

          <div className="yh-dock-block">
            <div className="yh-dock-label-row">
              <span>选择座驾</span>
              <span className="yh-dock-label-hint">1–5 局内热切</span>
            </div>
            <div className="yh-wheels-grid" role="group" aria-label="选择出击座驾">
              {WHEEL_ORDER.map((id) => {
                const active = !isDefaultWheel && selectedWheelId === id;
                return (
                  <button
                    key={id}
                    type="button"
                    aria-pressed={active}
                    className={`yh-wheel-slot-btn${active ? ' is-active' : ''}`}
                    onClick={(e) => {
                      onSelectWheel(id);
                      springPop(e.currentTarget);
                    }}
                  >
                    {WHEEL_SHORT_LABELS[id]}
                  </button>
                );
              })}
              <button
                type="button"
                aria-pressed={isDefaultWheel}
                className={`yh-wheel-slot-btn${isDefaultWheel ? ' is-active' : ''}`}
                onClick={(e) => {
                  onUseDefaultWheel();
                  springPop(e.currentTarget);
                }}
              >
                默认配车
              </button>
            </div>
          </div>
        </div>

        <div>
          <div className="yh-dock-summary yh-tabular" ref={summaryRef}>
            第 {selectedLevelIdx + 1} 关 · {WHEEL_SHORT_LABELS[selectedWheelId]} ·{' '}
            {wheel.maxSpeed.toFixed(1)} m/s
          </div>
          <div
            ref={railRef}
            id="yh-slide-rail"
            className="yh-slide-rail"
            role="button"
            tabIndex={0}
            aria-label="滑动或按回车确认出击配置"
            onPointerDown={handlePointerDown}
            onMouseDown={handleMouseDown}
            onKeyDown={handleRailKeyDown}
          >
            <div ref={fillRef} className="yh-slide-fill" aria-hidden="true" />
            <span ref={labelRef} className="yh-slide-label">
              滑动进入厨房 ›››
            </span>
            <span
              ref={handleRef}
              id="yh-slide-handle"
              className="yh-slide-handle"
              aria-hidden="true"
            >
              <ArrowRight size={16} strokeWidth={2.4} />
            </span>
          </div>
        </div>
      </div>

      {/* Perforated Boarding Pass Overlay */}
      <div
        className={`yh-ticket${ticketOpen ? ' is-open' : ''}`}
        role="region"
        aria-label="出击通行证"
        aria-hidden={!ticketOpen}
      >
        <div>
          <div className="yh-tk-top">
            <div>
              <div className="yh-tk-eyebrow">LAUNCH PASS</div>
              <div className="yh-tk-num yh-tabular">{stageNum}</div>
              <div className="yh-tk-stage-label">{stageShortName}</div>
            </div>
            <div className="yh-tk-seal">
              <div className="yh-tk-check-badge" aria-hidden="true">
                <svg width="28" height="28" viewBox="0 0 54 54" fill="none">
                  <path
                    className="yh-tk-check-path"
                    d="M14 28 L23 37 L40 18"
                    stroke="currentColor"
                    strokeWidth="5.2"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                </svg>
              </div>
              <span className="yh-tk-badge-text">READY</span>
            </div>
          </div>

          <div className="yh-tk-divider" />

          <div className="yh-tk-meta-grid">
            <div>
              <div className="yh-tk-meta-k">极速上限</div>
              <strong className="yh-tk-meta-v yh-mono">
                {wheel.maxSpeed.toFixed(1)} m/s
              </strong>
            </div>
            <div>
              <div className="yh-tk-meta-k">最佳纪录</div>
              <strong className="yh-tk-meta-v yh-mono">
                {formatDurationMs(record?.bestTimeMs ?? null)}
              </strong>
            </div>
          </div>

          <div className="yh-tk-wheel-box">
            <div className="yh-tk-wheel-av" aria-hidden="true">
              <Disc3 size={18} strokeWidth={2.2} />
            </div>
            <div style={{ minWidth: 0 }}>
              <div className="yh-tk-meta-k">出击座驾</div>
              <strong className="yh-tk-meta-v" style={{ fontSize: '12.5px' }}>
                {wheel.name}
              </strong>
            </div>
          </div>

          <div className="yh-tk-barcode" aria-hidden="true">
            <span style={{ flex: 2 }} />
            <span style={{ flex: 1 }} />
            <span style={{ flex: 3 }} />
            <span style={{ flex: 1 }} />
            <span style={{ flex: 1 }} />
            <span style={{ flex: 2.5 }} />
            <span style={{ flex: 1 }} />
            <span style={{ flex: 2 }} />
            <span style={{ flex: 1 }} />
            <span style={{ flex: 3 }} />
            <span style={{ flex: 1 }} />
            <span style={{ flex: 1.5 }} />
            <span style={{ flex: 2 }} />
            <span style={{ flex: 1 }} />
            <span style={{ flex: 2.5 }} />
            <span style={{ flex: 1 }} />
            <span style={{ flex: 3 }} />
            <span style={{ flex: 1 }} />
          </div>
        </div>

        <div className="yh-tk-actions">
          <button type="button" className="yh-tk-go" onClick={onLaunch}>
            <Play size={14} fill="currentColor" aria-hidden="true" />
            <span>立即进入厨房</span>
          </button>
          <button
            type="button"
            className="yh-tk-reset"
            onClick={handleCloseTicket}
          >
            重新配置
          </button>
        </div>
      </div>
    </aside>
  );
}
