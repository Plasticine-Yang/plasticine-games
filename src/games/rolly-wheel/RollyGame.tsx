import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  AlertTriangle,
  ArrowRight,
  Box,
  Building2,
  Camera,
  Flag,
  Flame,
  HelpCircle,
  Play,
  RotateCcw,
  Skull,
  SlidersHorizontal,
  Trophy,
  Upload,
  X,
} from 'lucide-react';
import type { GameShellProps } from '../../shared/types';
import { formatDurationMs, useGamesStore } from '../../shared/store';
import { CheeseChargeRing } from './CheeseChargeRing';
import { RollyEngine } from './engine';
import { LEVELS, WHEEL_ORDER, WHEEL_SPECS } from './levels';
import {
  DEFAULT_TUNING,
  type HudSnapshot,
  type LevelDef,
  type PhysicsTuning,
  type WheelId,
} from './types';

type ExtendedLevelDef = LevelDef & {
  difficulty?: 1 | 2 | 3 | 4 | 5;
  difficultyLabel?: string;
};

type ExtendedHudSnapshot = HudSnapshot & {
  rendererBackend?: 'WebGPU' | 'WebGL2';
  leftFootActive?: boolean;
  rightFootActive?: boolean;
  customMouseName?: string | null;
  customWheelName?: string | null;
  levelTheme?: 'sky_planks' | 'indoor_kitchen';
  wheelSwitchNonce?: number;
  chargeRingX?: number;
  chargeRingY?: number;
  chargeRingVisible?: boolean;
};

type ExtendedRollyEngine = RollyEngine & {
  returnToBuilding?: () => void;
  loadCustomMouseGlb?: (file: File) => Promise<string>;
  loadCustomWheelGlb?: (file: File) => Promise<string>;
  resetCustomMouse?: () => void;
  resetCustomWheel?: () => void;
};

const INITIAL_HUD: ExtendedHudSnapshot = {
  levelIndex: 0,
  wheelId: 'red_wax_cheese',
  phase: 'intro',
  speed: 0,
  maxSpeed: 17.4,
  wheelLean: 0,
  balanceZ: 0,
  jumpCharge: 0,
  isGrounded: true,
  isWallRiding: false,
  wallSide: 0,
  checkpointIndex: -1,
  totalCheckpoints: 2,
  collectedCount: 0,
  totalCollectibles: 8,
  elapsedMs: 0,
  falls: 0,
  wipeoutMessage: '',
  progressPct: 0,
  cameraMode: 'standard',
};

const SLIDER_DEFS: Array<{
  key: keyof PhysicsTuning;
  label: string;
  min: number;
  max: number;
  step: number;
}> = [
  { key: 'driveScale', label: '蹬轮推进力', min: 0.4, max: 2.0, step: 0.05 },
  { key: 'maxSpeedScale', label: '极速上限', min: 0.5, max: 2.0, step: 0.05 },
  { key: 'turnScale', label: '转向灵敏度', min: 0.5, max: 2.0, step: 0.05 },
  { key: 'balanceSensitivity', label: '倾角灵敏度', min: 0.2, max: 2.0, step: 0.05 },
  { key: 'gravityScale', label: '重力倍率', min: 0.4, max: 1.8, step: 0.05 },
  { key: 'jumpScale', label: '蓄力跳跃力', min: 0.6, max: 2.0, step: 0.05 },
  { key: 'wallRideGrip', label: '贴墙吸附力', min: 0.4, max: 2.0, step: 0.05 },
  { key: 'frictionScale', label: '抓地摩擦', min: 0.3, max: 2.0, step: 0.05 },
];

const LEVEL_SHORT_NAMES = [
  '瓷盆漩涡',
  '浓咖回廊',
  '烘焙飞墙',
  '酒窖飘移',
  '盛宴锅塔',
];

const WHEEL_SHORT_LABELS: Record<WheelId, string> = {
  rolly_cheese: '奶酪轮',
  donut: '甜甜圈',
  cookie_tin: '饼干盒盖',
  bottle_cap: '汽水瓶盖',
  red_wax_cheese: '红蜡轮',
};

function CheeseIcon() {
  return (
    <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M3 12L19 5l2 7v7H3v-7z" />
      <circle cx="9.5" cy="14.5" r="1.4" fill="currentColor" stroke="none" />
      <circle cx="15" cy="13" r="1.2" fill="currentColor" stroke="none" />
      <circle cx="16.5" cy="16.5" r="1" fill="currentColor" stroke="none" />
    </svg>
  );
}

function GpuBackendBadge({
  backend,
  dark = false,
}: {
  backend?: 'WebGPU' | 'WebGL2';
  dark?: boolean;
}) {
  const isWebGPU = backend === 'WebGPU';
  const label = backend ?? 'GPU…';
  return (
    <span
      className={`yr-gpu-pill${dark ? ' is-dark' : isWebGPU ? '' : ' is-fallback'}`}
      title={
        isWebGPU
          ? '当前渲染后端：Three.js WebGPU'
          : backend === 'WebGL2'
            ? '当前渲染后端：WebGL2 兼容回退'
            : '正在初始化渲染器'
      }
    >
      <span className="yr-gpu-dot" aria-hidden="true" />
      <span>{label}</span>
    </span>
  );
}

export function RollyGame({ paused, onExit }: GameShellProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<RollyEngine | null>(null);
  const mouseFileInputRef = useRef<HTMLInputElement | null>(null);
  const wheelFileInputRef = useRef<HTMLInputElement | null>(null);
  const wheelToastTimerRef = useRef<number | null>(null);
  const prevWheelNonceRef = useRef<number | undefined>(undefined);

  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [tuning, setTuning] = useState<PhysicsTuning>({ ...DEFAULT_TUNING });
  const [debugOpen, setDebugOpen] = useState(false);
  const [showTips, setShowTips] = useState(false);
  const [wheelToastVisible, setWheelToastVisible] = useState(false);
  const [wheelToastKey, setWheelToastKey] = useState(0);

  const [mouseGlbError, setMouseGlbError] = useState<string | null>(null);
  const [wheelGlbError, setWheelGlbError] = useState<string | null>(null);
  const [mouseGlbLoading, setMouseGlbLoading] = useState(false);
  const [wheelGlbLoading, setWheelGlbLoading] = useState(false);
  const [localMouseName, setLocalMouseName] = useState<string | null>(null);
  const [localWheelName, setLocalWheelName] = useState<string | null>(null);

  const rollyRecords = useGamesStore((s) => s.rollyRecords);
  const recordRollyWin = useGamesStore((s) => s.recordRollyWin);
  const incrementRollyFalls = useGamesStore((s) => s.incrementRollyFalls);

  const hudExt = hud as ExtendedHudSnapshot;

  const [searchParams] = useSearchParams();
  const initialLaunchRef = useRef<{ level: number; wheel: WheelId | null } | null>(null);
  if (initialLaunchRef.current === null) {
    const rawLevel = searchParams.get('level');
    const parsedLevel = rawLevel !== null ? Number.parseInt(rawLevel, 10) : 0;
    const clampedLevel = Number.isFinite(parsedLevel)
      ? Math.max(0, Math.min(LEVELS.length - 1, parsedLevel))
      : 0;
    const rawWheel = searchParams.get('wheel');
    const validWheel =
      rawWheel && rawWheel in WHEEL_SPECS ? (rawWheel as WheelId) : null;
    initialLaunchRef.current = { level: clampedLevel, wheel: validWheel };
  }

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const launch = initialLaunchRef.current ?? { level: 0, wheel: null };
    let cancelled = false;
    const engine = new RollyEngine(el, {
      onHudUpdate: (snap) => {
        if (!cancelled) setHud(snap);
      },
      onLevelWin: (lvlIdx, timeMs, falls) => {
        if (!cancelled) recordRollyWin(lvlIdx, timeMs, falls);
      },
      onFall: () => {
        if (!cancelled) incrementRollyFalls();
      },
    });
    engineRef.current = engine;

    void engine.init(launch.level).then(() => {
      if (cancelled) {
        engine.dispose();
        return;
      }
      if (launch.wheel && launch.wheel !== LEVELS[launch.level]?.wheelId) {
        engine.setWheel(launch.wheel);
      }
    });

    return () => {
      cancelled = true;
      engine.dispose();
      if (engineRef.current === engine) engineRef.current = null;
    };
  }, [incrementRollyFalls, recordRollyWin]);

  useEffect(() => {
    engineRef.current?.setPaused(paused);
  }, [paused]);

  useEffect(() => {
    engineRef.current?.setTuning(tuning);
  }, [tuning]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.code === 'Tab') {
        e.preventDefault();
        setDebugOpen((o) => !o);
        return;
      }
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.code === 'KeyV') {
        setDebugOpen((o) => !o);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const triggerWheelToast = () => {
    setWheelToastKey((k) => k + 1);
    setWheelToastVisible(true);
    if (wheelToastTimerRef.current !== null) {
      window.clearTimeout(wheelToastTimerRef.current);
    }
    wheelToastTimerRef.current = window.setTimeout(() => {
      setWheelToastVisible(false);
      wheelToastTimerRef.current = null;
    }, 1800);
  };

  useEffect(() => {
    const nonce = hudExt.wheelSwitchNonce;
    if (nonce === undefined) return;
    if (prevWheelNonceRef.current === undefined) {
      prevWheelNonceRef.current = nonce;
      return;
    }
    if (nonce !== prevWheelNonceRef.current) {
      prevWheelNonceRef.current = nonce;
      triggerWheelToast();
    }
  }, [hudExt.wheelSwitchNonce]);

  useEffect(() => {
    return () => {
      if (wheelToastTimerRef.current !== null) {
        window.clearTimeout(wheelToastTimerRef.current);
      }
    };
  }, []);

  const currentLevel = LEVELS[hud.levelIndex] ?? LEVELS[0];
  const currentLevelExt = currentLevel as ExtendedLevelDef;
  const currentDifficultyLabel = currentLevelExt.difficultyLabel;
  const currentWheel = WHEEL_SPECS[hud.wheelId];
  const currentRecord = rollyRecords[hud.levelIndex];
  const leanAbs = Math.min(1, Math.abs(hud.wheelLean));
  const balanceDanger = leanAbs > 0.72;
  const speedKmh = Math.round(hud.speed * 3.6);
  const fallbackRingX = typeof window !== 'undefined' ? window.innerWidth * 0.56 : 560;
  const fallbackRingY = typeof window !== 'undefined' ? window.innerHeight * 0.48 : 340;
  const chargeRingX =
    typeof hudExt.chargeRingX === 'number' && Number.isFinite(hudExt.chargeRingX)
      ? hudExt.chargeRingX
      : fallbackRingX;
  const chargeRingY =
    typeof hudExt.chargeRingY === 'number' && Number.isFinite(hudExt.chargeRingY)
      ? hudExt.chargeRingY
      : fallbackRingY;
  const chargeRingVisible =
    hudExt.chargeRingVisible ?? (hud.phase === 'playing' && hud.jumpCharge > 0.005);

  const activeMouseName =
    hudExt.customMouseName !== undefined ? hudExt.customMouseName : localMouseName;
  const activeWheelName =
    hudExt.customWheelName !== undefined ? hudExt.customWheelName : localWheelName;
  const leftFootActive = Boolean(hudExt.leftFootActive);
  const rightFootActive = Boolean(hudExt.rightFootActive);

  const handleSelectLevel = (idx: number) => {
    engineRef.current?.loadLevel(idx, true);
  };

  const handleSelectWheel = (wheelId: WheelId, showStrip = false) => {
    engineRef.current?.setWheel(wheelId);
    if (showStrip) triggerWheelToast();
  };

  const handleReturnToBuilding = () => {
    const ext = engineRef.current as ExtendedRollyEngine | null;
    if (ext?.returnToBuilding) {
      ext.returnToBuilding();
    } else {
      engineRef.current?.loadLevel(0, false);
    }
  };

  const handleUploadMouseGlb = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setMouseGlbError(null);
    const ext = engineRef.current as ExtendedRollyEngine | null;
    if (!ext?.loadCustomMouseGlb) {
      setMouseGlbError('当前引擎暂未就绪，请稍后重试');
      return;
    }
    setMouseGlbLoading(true);
    try {
      const name = await ext.loadCustomMouseGlb(file);
      setLocalMouseName(name || file.name);
    } catch (err) {
      setMouseGlbError(err instanceof Error ? err.message : '老鼠 GLB 解析失败');
    } finally {
      setMouseGlbLoading(false);
    }
  };

  const handleResetMouseGlb = () => {
    setMouseGlbError(null);
    setLocalMouseName(null);
    (engineRef.current as ExtendedRollyEngine | null)?.resetCustomMouse?.();
  };

  const handleUploadWheelGlb = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (!file) return;
    setWheelGlbError(null);
    const ext = engineRef.current as ExtendedRollyEngine | null;
    if (!ext?.loadCustomWheelGlb) {
      setWheelGlbError('当前引擎暂未就绪，请稍后重试');
      return;
    }
    setWheelGlbLoading(true);
    try {
      const name = await ext.loadCustomWheelGlb(file);
      setLocalWheelName(name || file.name);
    } catch (err) {
      setWheelGlbError(err instanceof Error ? err.message : '轮子 GLB 解析失败');
    } finally {
      setWheelGlbLoading(false);
    }
  };

  const handleResetWheelGlb = () => {
    setWheelGlbError(null);
    setLocalWheelName(null);
    (engineRef.current as ExtendedRollyEngine | null)?.resetCustomWheel?.();
  };

  const progressScale = Math.max(0, Math.min(1, hud.progressPct / 100));

  return (
    <div className="yr-canvas-stage">
      {/* 3D WebGPU / WebGL2 Canvas Mount */}
      <div ref={containerRef} className="yr-canvas-mount" />

      {/* Floating Swiss cheese radial jump charge meter beside the mouse */}
      <CheeseChargeRing
        charge={hud.jumpCharge}
        x={chargeRingX}
        y={chargeRingY}
        visible={chargeRingVisible}
      />

      {/* Top-center Yarrow telemetry HUD */}
      <div className="yr-hud-top">
        <div className="yr-telemetry-pill">
          <span className="yr-telemetry-dot" aria-hidden="true" />
          <span className="yr-telemetry-title">{currentLevel.title}</span>
          <GpuBackendBadge backend={hudExt.rendererBackend} />
          <span className="yr-telemetry-sep" aria-hidden="true" />
          <span className="yr-telemetry-stat">{formatDurationMs(hud.elapsedMs)}</span>
          <span className="yr-telemetry-stat" title="已收集奶酪块">
            <CheeseIcon />
            <span>
              {hud.collectedCount}/{hud.totalCollectibles}
            </span>
          </span>
          <span className="yr-telemetry-stat is-danger" title="倾倒/坠落次数">
            <Skull size={13} strokeWidth={2.2} aria-hidden="true" />
            <span>{hud.falls}</span>
          </span>
          <span className="yr-telemetry-stat is-success" title="检查点进度">
            <Flag size={12} strokeWidth={2.2} aria-hidden="true" />
            <span>
              {Math.max(0, hud.checkpointIndex + 1)}/{hud.totalCheckpoints}
            </span>
          </span>
        </div>

        {/* 5-level forest green switcher pills */}
        <div className="yr-level-strip" role="group" aria-label="切换厨房关卡">
          {LEVELS.map((lvl) => {
            const active = lvl.index === hud.levelIndex;
            const done = rollyRecords[lvl.index]?.completed;
            const isAtrium = lvl.index === 0;
            const lvlDifficulty = (lvl as ExtendedLevelDef).difficultyLabel;
            return (
              <button
                key={lvl.id}
                type="button"
                aria-pressed={active}
                onClick={() => handleSelectLevel(lvl.index)}
                className={`yr-level-btn${active ? ' is-active' : ''}${done ? ' is-done' : ''}`}
                title={`${lvl.title}${lvlDifficulty ? ` · ${lvlDifficulty}` : ''} · ${WHEEL_SPECS[lvl.wheelId].name}`}
              >
                {isAtrium ? (
                  <Building2 size={12} strokeWidth={2.2} aria-hidden="true" />
                ) : (
                  <span className="yr-mono">{lvl.index + 1}</span>
                )}
                <span className="yr-level-label-text">
                  {LEVEL_SHORT_NAMES[lvl.index] ?? lvl.title}
                </span>
                {done && <Trophy size={11} strokeWidth={2.2} aria-hidden="true" />}
              </button>
            );
          })}
        </div>

        {/* Slim course progress bar driven by transform: scaleX */}
        <div className="yr-progress-track" aria-hidden="true">
          <div
            className="yr-progress-fill"
            style={{ transform: `scaleX(${progressScale.toFixed(4)})` }}
          />
        </div>
      </div>

      {/* Transient Wheel Quick-Swap HUD Strip */}
      {wheelToastVisible && (
        <div key={wheelToastKey} className="animate-wheel-toast yr-wheel-toast">
          {WHEEL_ORDER.map((wid, idx) => {
            const active = hud.wheelId === wid;
            return (
              <div
                key={wid}
                className={`yr-wheel-chip${active ? ' is-active' : ''}`}
              >
                <span className="yr-wheel-chip-num">{idx + 1}</span>
                <span>{WHEEL_SHORT_LABELS[wid]}</span>
              </div>
            );
          })}
        </div>
      )}

      {/* Lean Balance Bar & Wall-Ride Callout */}
      <div className="yr-lean-stack">
        {hud.isWallRiding && (
          <div className="animate-wall-glow yr-wallride-pill">
            <Flame size={14} strokeWidth={2.3} aria-hidden="true" />
            <span>WALL-RIDE! 按 Space 弹射跳墙</span>
          </div>
        )}

        <div
          className={`yr-lean-pill${balanceDanger ? ' animate-hazard-pulse is-danger' : ''}`}
        >
          <span className={`yr-lean-label${balanceDanger ? ' is-danger' : ''}`}>
            {balanceDanger ? (
              <>
                <AlertTriangle size={13} strokeWidth={2.4} aria-hidden="true" />
                <span>反打 A/D</span>
              </>
            ) : (
              <span>倾角</span>
            )}
          </span>

          <div className="yr-lean-track" aria-hidden="true">
            <div className="yr-lean-safe" />
            <div className="yr-lean-edge is-left" />
            <div className="yr-lean-edge is-right" />
            <div className="yr-lean-center" />
            <div
              className={`yr-lean-marker${balanceDanger ? ' is-danger' : ''}`}
              style={{ left: `${50 + hud.wheelLean * 46}%` }}
            />
          </div>

          <span className="yr-lean-speed">{speedKmh} km/h</span>
        </div>
      </div>

      {/* Help Tips Popover */}
      {showTips && (
        <div className="yr-tips-sheet" role="region" aria-label="操作与玩法秘籍">
          <div className="yr-tips-head">
            <span className="yr-tips-title">
              <HelpCircle size={15} strokeWidth={2.2} aria-hidden="true" />
              <span>操作与玩法秘籍</span>
            </span>
            <button
              type="button"
              onClick={() => setShowTips(false)}
              className="yr-surface-icon-btn"
              aria-label="关闭玩法提示"
            >
              <X size={14} strokeWidth={2.2} aria-hidden="true" />
            </button>
          </div>
          <ul className="yr-tips-list">
            <li>
              <strong>Q / E 双脚蹬轮：</strong>单按 Q 左脚、E 右脚，交替点按加速，<strong>双按全速狂奔</strong>！
            </li>
            <li>
              <strong>Space 蓄力跳：</strong>按住蓄满奶酪圆环，松手飞越旋涡与机关。
            </li>
            <li>
              <strong>公转 / 滑动锅铲：</strong>抓准节奏登板会被平台稳稳承载。
            </li>
            <li>
              <strong>瓷砖防溅背墙：</strong>高速斜切金色花纹背墙触发贴墙滑行，按 Space 弹射跃向对墙。
            </li>
            <li>
              <strong>1–5 切座驾 / B 返回大厅：</strong>随时热切圆轮，默认已采用丝滑爽玩物理手感。
            </li>
            <li>
              <strong>Tab / V 调参台：</strong>微调物理参数，并支持导入本地 <strong>.glb/.gltf</strong> 模型热替换。
            </li>
          </ul>
        </div>
      )}

      {/* Bottom Forest Control Hints Bar */}
      <div className="yr-controls-bar" role="toolbar" aria-label="快捷操作提示">
        <span className="yr-ctrl-group">
          <span className={`yr-keycap${leftFootActive ? ' is-active' : ''}`}>Q</span>
          <span className={`yr-keycap${rightFootActive ? ' is-active' : ''}`}>E</span>
          <span>蹬轮 / 双按狂奔</span>
        </span>

        <span className="yr-ctrl-sep" aria-hidden="true" />

        <span className="yr-ctrl-group">
          <span className="yr-keycap">Space</span>
          <span>蓄力跳</span>
        </span>

        <span className="yr-ctrl-sep" aria-hidden="true" />

        <button
          id="yr-btn-tuning"
          type="button"
          onClick={() => setDebugOpen((o) => !o)}
          className={`yr-ctrl-btn${debugOpen ? ' is-active' : ''}`}
          aria-pressed={debugOpen}
          title="打开/关闭调参台与 GLB 热替换 (Tab / V)"
        >
          <span className={`yr-keycap${debugOpen ? ' is-active' : ''}`}>Tab</span>
          <span>调参台</span>
        </button>

        <span className="yr-ctrl-sep" aria-hidden="true" />

        <button
          type="button"
          onClick={triggerWheelToast}
          className="yr-ctrl-btn"
          title="按数字键 1–5 随时切换座驾"
        >
          <span className="yr-keycap">1-5</span>
          <span>切座驾</span>
        </button>

        <span className="yr-ctrl-sep" aria-hidden="true" />

        <button
          type="button"
          onClick={handleReturnToBuilding}
          className="yr-ctrl-btn"
          title="返回瓷盆漩涡大厅 (B)"
        >
          <span className="yr-keycap">B</span>
          <span>回大厅</span>
        </button>

        <span className="yr-ctrl-sep" aria-hidden="true" />

        <button
          type="button"
          onClick={() => engineRef.current?.respawnAtCheckpoint()}
          className="yr-ctrl-btn"
          title="回到检查点 (R)"
          aria-label="回到检查点"
        >
          <RotateCcw size={13} strokeWidth={2.2} aria-hidden="true" />
          <span className="yr-mono">R</span>
        </button>

        <button
          type="button"
          onClick={() => engineRef.current?.cycleCamera()}
          className="yr-ctrl-btn"
          title="切换视角 (C)"
          aria-label="切换视角"
        >
          <Camera size={13} strokeWidth={2.2} aria-hidden="true" />
          <span>
            {hud.cameraMode === 'standard' ? '标准' : hud.cameraMode === 'close' ? '特写' : '广角'}
          </span>
        </button>

        <button
          type="button"
          onClick={() => setShowTips((s) => !s)}
          className={`yr-ctrl-btn${showTips ? ' is-active' : ''}`}
          title="玩法提示"
          aria-label="开关玩法提示"
          aria-pressed={showTips}
        >
          <HelpCircle size={14} strokeWidth={2.2} aria-hidden="true" />
        </button>
      </div>

      {/* Right-side Yarrow Physics Tuning Drawer (NO presets, defaults to 丝滑爽玩) */}
      {debugOpen && (
        <aside className="yr-drawer" aria-label="物理调参台">
          <div className="yr-drawer-head">
            <div>
              <h3 className="yr-drawer-title">
                <SlidersHorizontal size={15} strokeWidth={2.2} aria-hidden="true" />
                <span>物理调参台</span>
              </h3>
              <div className="yr-drawer-sub">
                <GpuBackendBadge backend={hudExt.rendererBackend} dark />
                <span>Tab / V 开关</span>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setDebugOpen(false)}
              className="yr-drawer-close"
              aria-label="关闭物理调参台"
            >
              <X size={15} strokeWidth={2.2} aria-hidden="true" />
            </button>
          </div>

          <div className="yr-drawer-body">
            {/* External GLB Asset Hot-Swap */}
            <div className="yr-drawer-section">
              <div className="yr-drawer-label">
                <span className="yr-drawer-label-left">
                  <Box size={13} strokeWidth={2.2} aria-hidden="true" />
                  <span>外部 GLB 热替换</span>
                </span>
              </div>

              <div className="yr-glb-row">
                <div className="yr-glb-meta">
                  <span>自定义老鼠 GLB</span>
                  <span className="yr-glb-name">
                    {mouseGlbLoading ? '加载中…' : activeMouseName ?? '内置毛绒鼠'}
                  </span>
                </div>
                <input
                  ref={mouseFileInputRef}
                  type="file"
                  accept=".glb,.gltf"
                  style={{ display: 'none' }}
                  onChange={handleUploadMouseGlb}
                />
                <div className="yr-glb-actions">
                  <button
                    type="button"
                    onClick={() => mouseFileInputRef.current?.click()}
                    disabled={mouseGlbLoading}
                    className="yr-glb-upload"
                  >
                    <Upload size={12} strokeWidth={2.2} aria-hidden="true" />
                    <span>选择 .glb/.gltf</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleResetMouseGlb}
                    className="yr-glb-reset"
                  >
                    重置
                  </button>
                </div>
                {mouseGlbError && <p className="yr-glb-error">{mouseGlbError}</p>}
              </div>

              <div className="yr-glb-row">
                <div className="yr-glb-meta">
                  <span>自定义轮子 GLB</span>
                  <span className="yr-glb-name">
                    {wheelGlbLoading ? '加载中…' : activeWheelName ?? '内置座驾轮'}
                  </span>
                </div>
                <input
                  ref={wheelFileInputRef}
                  type="file"
                  accept=".glb,.gltf"
                  style={{ display: 'none' }}
                  onChange={handleUploadWheelGlb}
                />
                <div className="yr-glb-actions">
                  <button
                    type="button"
                    onClick={() => wheelFileInputRef.current?.click()}
                    disabled={wheelGlbLoading}
                    className="yr-glb-upload"
                  >
                    <Upload size={12} strokeWidth={2.2} aria-hidden="true" />
                    <span>选择 .glb/.gltf</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleResetWheelGlb}
                    className="yr-glb-reset"
                  >
                    重置
                  </button>
                </div>
                {wheelGlbError && <p className="yr-glb-error">{wheelGlbError}</p>}
              </div>
            </div>

            {/* Live Wheel Switcher */}
            <div className="yr-drawer-section">
              <div className="yr-drawer-label">
                <span>切换座驾圆轮</span>
                <span className="yr-drawer-hint">1–5 快捷键</span>
              </div>
              <div className="yr-wheel-list">
                {WHEEL_ORDER.map((wid, idx) => {
                  const spec = WHEEL_SPECS[wid];
                  const active = hud.wheelId === wid;
                  return (
                    <button
                      key={wid}
                      type="button"
                      aria-pressed={active}
                      onClick={() => handleSelectWheel(wid, true)}
                      className={`yr-wheel-item${active ? ' is-active' : ''}`}
                    >
                      <span className="yr-wheel-idx">{idx + 1}</span>
                      <span>{spec.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Fine-Tuning Sliders (defaults to 丝滑爽玩, no presets) */}
            <div className="yr-drawer-section">
              <div className="yr-drawer-label">
                <span>物理微调参数</span>
                <span className="yr-drawer-hint">默认丝滑爽玩</span>
              </div>
              <div className="yr-slider-list">
                {SLIDER_DEFS.map((def) => {
                  const sliderId = `yr-tuning-${def.key}`;
                  return (
                    <div key={def.key}>
                      <div className="yr-slider-head">
                        <label htmlFor={sliderId} className="yr-slider-name">
                          {def.label}
                        </label>
                        <span className="yr-slider-val">
                          {tuning[def.key].toFixed(2)}×
                        </span>
                      </div>
                      <input
                        id={sliderId}
                        type="range"
                        className="yr-slider appearance-none"
                        min={def.min}
                        max={def.max}
                        step={def.step}
                        value={tuning[def.key]}
                        onChange={(e) =>
                          setTuning((prev) => ({
                            ...prev,
                            [def.key]: parseFloat(e.target.value),
                          }))
                        }
                      />
                    </div>
                  );
                })}
              </div>
            </div>
          </div>

          <div className="yr-drawer-foot">
            <button
              type="button"
              onClick={() => setTuning({ ...DEFAULT_TUNING })}
              className="yr-btn-forest"
            >
              <RotateCcw size={14} strokeWidth={2.2} aria-hidden="true" />
              <span>重置默认参数（丝滑爽玩）</span>
            </button>
          </div>
        </aside>
      )}

      {/* Intro Sheet */}
      {hud.phase === 'intro' && (
        <div className="yr-intro-wrap">
          <div className="yr-intro-sheet">
            <div className="yr-intro-pill">
              <span>
                {currentLevel.index === 0
                  ? `厨房大厅 · 1/${LEVELS.length}`
                  : `第 ${currentLevel.index + 1} / ${LEVELS.length} 关`}
              </span>
              <span>·</span>
              <span>{currentWheel.name}</span>
              {currentDifficultyLabel && (
                <>
                  <span>·</span>
                  <span title="关卡难度">{currentDifficultyLabel}</span>
                </>
              )}
            </div>
            <h2 className="yr-intro-title">{currentLevel.title}</h2>
            <p className="yr-intro-sub">{currentLevel.subtitle}</p>
            <p className="yr-intro-quote">{currentLevel.loreQuote}</p>

            {currentRecord?.completed && (
              <div className="yr-intro-record yr-tabular">
                <Trophy size={13} strokeWidth={2.2} aria-hidden="true" />
                <span>
                  最佳纪录：{formatDurationMs(currentRecord.bestTimeMs)} · 倾倒{' '}
                  {currentRecord.bestFalls} 次
                </span>
              </div>
            )}

            <button
              type="button"
              onClick={() => engineRef.current?.startPlaying()}
              className="yr-btn-sprout yr-intro-cta"
            >
              <Play size={16} fill="currentColor" aria-hidden="true" />
              <span>开始滚动 (Q / E / W / Space)</span>
            </button>
          </div>
        </div>
      )}

      {/* Tip-Over / Fell-Off Wipeout Toast */}
      {(hud.phase === 'tipped_over' || hud.phase === 'fell_off') && (
        <div className="yr-wipeout-wrap">
          <div className="animate-wipeout-pop yr-wipeout-toast">
            <div className="yr-wipeout-msg">{hud.wipeoutMessage}</div>
            <div className="yr-wipeout-sub">
              {hud.phase === 'tipped_over' ? '奶酪轮原地扶正中…' : '正在检查点重生…'}
            </div>
          </div>
        </div>
      )}

      {/* Level Clear / All Clear Modal */}
      {(hud.phase === 'level_clear' || hud.phase === 'all_clear') && (
        <div className="yr-modal-backdrop" role="dialog" aria-modal="true" aria-labelledby="yr-clear-title">
          <div className="yr-modal-sheet">
            <div className="yr-modal-badge" aria-hidden="true">
              <Trophy size={28} strokeWidth={2.2} />
            </div>
            <h2 id="yr-clear-title" className="yr-modal-title">
              {hud.phase === 'all_clear' ? '征服厨房奥德赛' : '关卡突破'}
            </h2>
            <p className="yr-modal-sub">
              {hud.phase === 'all_clear'
                ? '你已通关全部 5 座室内厨房奇观，正式加冕盛宴厨神鼠王。'
                : `${currentLevel.title} 已完成`}
            </p>

            <div className="yr-clear-divider" />

            <div className="yr-clear-metrics">
              <div>
                <div className="yr-clear-metric-k">用时</div>
                <div className="yr-clear-metric-v">
                  {formatDurationMs(hud.elapsedMs)}
                </div>
              </div>
              <div>
                <div className="yr-clear-metric-k">奶酪</div>
                <div className="yr-clear-metric-v">
                  {hud.collectedCount}/{hud.totalCollectibles}
                </div>
              </div>
              <div>
                <div className="yr-clear-metric-k">失误</div>
                <div className="yr-clear-metric-v is-danger">
                  {hud.falls} 次
                </div>
              </div>
            </div>

            <div className="yr-modal-actions">
              {hud.phase === 'level_clear' && LEVELS[hud.levelIndex + 1] && (
                <button
                  type="button"
                  onClick={() => handleSelectLevel(hud.levelIndex + 1)}
                  className="yr-btn-sprout"
                >
                  <span>下一关：{LEVELS[hud.levelIndex + 1].title}</span>
                  <ArrowRight size={15} strokeWidth={2.3} aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                onClick={() => engineRef.current?.loadLevel(hud.levelIndex, false)}
                className="yr-btn-forest"
              >
                <RotateCcw size={14} strokeWidth={2.2} aria-hidden="true" />
                <span>再刷一次冲纪录</span>
              </button>
              <button
                type="button"
                onClick={onExit}
                className="yr-btn-ghost"
              >
                返回 Plasticine Games 主导航页
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default RollyGame;
