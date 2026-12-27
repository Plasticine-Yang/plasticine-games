import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { useSearchParams } from 'react-router-dom';
import {
  Flame,
  RotateCcw,
  SlidersHorizontal,
  X,
  Trophy,
  Skull,
  ArrowRight,
  HelpCircle,
  Camera,
  Play,
  Flag,
  Building2,
  Upload,
  Box,
} from 'lucide-react';
import type { GameShellProps } from '../../shared/types';
import { formatDurationMs, useGamesStore } from '../../shared/store';
import { RollyEngine } from './engine';
import { CheeseChargeRing } from './CheeseChargeRing';
import { LEVELS, WHEEL_ORDER, WHEEL_SPECS } from './levels';
import {
  DEFAULT_TUNING,
  TUNING_PRESETS,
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

function GpuBackendBadge({
  backend,
  compact = false,
}: {
  backend?: 'WebGPU' | 'WebGL2';
  compact?: boolean;
}) {
  const isWebGPU = backend === 'WebGPU';
  const label = backend ?? 'GPU…';
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2 py-0.5 font-mono font-bold tracking-tight ${
        compact ? 'text-[9px]' : 'text-[10px]'
      } ${
        isWebGPU
          ? 'border-emerald-400/40 bg-emerald-500/15 text-emerald-200'
          : backend === 'WebGL2'
            ? 'border-amber-400/35 bg-amber-500/15 text-amber-200'
            : 'border-white/20 bg-white/10 text-slate-300'
      }`}
      title={
        isWebGPU
          ? '当前渲染后端：Three.js WebGPU'
          : backend === 'WebGL2'
            ? '当前渲染后端：WebGL2 兼容回退'
            : '正在初始化渲染器'
      }
    >
      <span
        className={`h-1.5 w-1.5 rounded-full ${
          isWebGPU
            ? 'bg-gradient-to-br from-emerald-400 to-amber-300 shadow-[0_0_6px_rgba(52,211,153,0.85)]'
            : backend === 'WebGL2'
              ? 'bg-amber-400 shadow-[0_0_6px_rgba(251,191,36,0.65)]'
              : 'bg-slate-400'
        }`}
      />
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

  const applyPreset = (key: keyof typeof TUNING_PRESETS) => {
    setTuning({ ...TUNING_PRESETS[key].tuning });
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

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#1e1610]">
      {/* 3D WebGPU / WebGL2 Canvas Mount */}
      <div ref={containerRef} className="h-full w-full" />

      {/* Floating Swiss cheese radial jump charge meter beside the mouse */}
      <CheeseChargeRing
        charge={hud.jumpCharge}
        x={chargeRingX}
        y={chargeRingY}
        visible={chargeRingVisible}
      />

      {/* Top-center warm frosted HUD */}
      <div className="pointer-events-none fixed top-3 left-1/2 z-30 flex -translate-x-1/2 flex-col items-center gap-1.5">
        <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-2 rounded-2xl border border-white/10 bg-slate-950/72 px-3.5 py-1.5 text-xs shadow-lg backdrop-blur-md">
          <span
            className="h-2.5 w-2.5 rounded-full ring-1 ring-white/40"
            style={{ backgroundColor: currentWheel.accentColor }}
          />
          <span className="font-black text-white">{currentLevel.title}</span>
          <GpuBackendBadge backend={hudExt.rendererBackend} />
          <span className="h-3.5 w-px bg-white/20" />
          <span className="font-mono font-bold text-amber-300">
            {formatDurationMs(hud.elapsedMs)}
          </span>
          <span
            className="flex items-center gap-1 font-mono font-bold text-yellow-300"
            title="已收集奶酪块"
          >
            <span>🧀</span>
            {hud.collectedCount}/{hud.totalCollectibles}
          </span>
          <span
            className="flex items-center gap-1 font-mono font-bold text-rose-300"
            title="倾倒/坠落次数"
          >
            <Skull className="h-3.5 w-3.5" />
            {hud.falls}
          </span>
          <span className="hidden items-center gap-1 font-semibold text-emerald-300 sm:flex">
            <Flag className="h-3 w-3" />
            {Math.max(0, hud.checkpointIndex + 1)}/{hud.totalCheckpoints}
          </span>
        </div>

        {/* 5-level switcher pills (Level 0 highlighted as Grand Kitchen Atrium) */}
        <div className="pointer-events-auto flex items-center gap-1 rounded-xl border border-white/10 bg-slate-950/58 p-1 backdrop-blur-md">
          {LEVELS.map((lvl) => {
            const active = lvl.index === hud.levelIndex;
            const done = rollyRecords[lvl.index]?.completed;
            const isAtrium = lvl.index === 0;
            const lvlDifficulty = (lvl as ExtendedLevelDef).difficultyLabel;
            return (
              <button
                key={lvl.id}
                onClick={() => handleSelectLevel(lvl.index)}
                className={`flex items-center gap-1 rounded-lg px-2 py-0.5 text-[10px] font-bold transition ${
                  active
                    ? 'bg-amber-400 text-slate-950 shadow-sm'
                    : isAtrium
                      ? 'bg-amber-500/18 text-amber-200 ring-1 ring-amber-400/30 hover:bg-amber-500/30'
                      : 'text-slate-100/90 hover:bg-white/15'
                }`}
                title={`${lvl.title}${lvlDifficulty ? ` · ${lvlDifficulty}` : ''} · ${WHEEL_SPECS[lvl.wheelId].name}`}
              >
                {isAtrium ? (
                  <Building2
                    className={`h-2.5 w-2.5 ${active ? 'text-slate-950' : 'text-amber-300'}`}
                  />
                ) : (
                  <span>{lvl.index + 1}</span>
                )}
                <span className="hidden sm:inline">
                  {LEVEL_SHORT_NAMES[lvl.index] ?? lvl.title}
                </span>
                {done && (
                  <Trophy
                    className={`h-2.5 w-2.5 ${active ? 'text-slate-950' : 'text-emerald-300'}`}
                  />
                )}
              </button>
            );
          })}
        </div>

        {/* Slim course progress bar */}
        <div className="h-1 w-60 overflow-hidden rounded-full bg-slate-950/40 ring-1 ring-white/25">
          <div
            className="h-full rounded-full bg-gradient-to-r from-amber-400 via-yellow-300 to-emerald-400 transition-all duration-100"
            style={{ width: `${hud.progressPct}%` }}
          />
        </div>
      </div>

      {/* Transient Wheel Quick-Swap HUD Strip (pops ~1.8s on 1-5 switch) */}
      {wheelToastVisible && (
        <div
          key={wheelToastKey}
          className="animate-wheel-toast pointer-events-none fixed top-[102px] left-1/2 z-30 flex items-center gap-1 rounded-2xl border border-amber-300/30 bg-slate-950/82 px-2 py-1.5 shadow-2xl backdrop-blur-md"
        >
          {WHEEL_ORDER.map((wid, idx) => {
            const spec = WHEEL_SPECS[wid];
            const active = hud.wheelId === wid;
            return (
              <div
                key={wid}
                className={`flex items-center gap-1.5 rounded-xl border px-2 py-1 text-[10px] font-bold transition ${
                  active
                    ? 'border-amber-300 bg-amber-400 text-slate-950 shadow-sm shadow-amber-400/40'
                    : 'border-white/10 bg-white/5 text-slate-300'
                }`}
              >
                <span
                  className={`inline-flex h-4 w-4 items-center justify-center rounded font-mono text-[9px] font-black ${
                    active ? 'bg-slate-950/20 text-slate-950' : 'bg-white/10 text-slate-200'
                  }`}
                >
                  {idx + 1}
                </span>
                <span
                  className="h-2 w-2 rounded-full ring-1 ring-black/25"
                  style={{ backgroundColor: spec.accentColor }}
                />
                <span className="whitespace-nowrap">{WHEEL_SHORT_LABELS[wid]}</span>
              </div>
            );
          })}
        </div>
      )}

      {/* Compact Lean Balance Bar stacked cleanly above the bottom control hints */}
      <div className="pointer-events-none fixed bottom-[50px] left-1/2 z-30 flex -translate-x-1/2 flex-col items-center gap-1.5">
        {hud.isWallRiding && (
          <div className="animate-wall-glow flex items-center gap-1.5 rounded-full bg-amber-400 px-4 py-1 text-xs font-black tracking-wider text-slate-950 shadow-lg">
            <Flame className="h-4 w-4 fill-red-600 text-red-600" />
            <span>WALL-RIDE! 按 Space 弹射跳墙</span>
          </div>
        )}

        <div
          className={`flex items-center gap-2.5 rounded-xl border bg-slate-950/64 px-3 py-1.5 shadow-xl backdrop-blur-md ${
            balanceDanger ? 'animate-hazard-pulse border-red-400' : 'border-white/12'
          }`}
        >
          <span
            className={`whitespace-nowrap text-[10px] font-bold ${
              balanceDanger ? 'text-red-300' : 'text-slate-200'
            }`}
          >
            {balanceDanger ? '⚠️ 反打 A/D' : '倾角'}
          </span>

          <div className="relative h-2 w-44 overflow-hidden rounded-full bg-slate-800/90 ring-1 ring-white/15">
            <div className="absolute inset-y-0 left-[26%] right-[26%] bg-emerald-400/25" />
            <div className="absolute inset-y-0 left-0 w-[14%] bg-red-500/45" />
            <div className="absolute inset-y-0 right-0 w-[14%] bg-red-500/45" />
            <div className="absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 bg-white/60" />
            <div
              className={`absolute top-1/2 h-3 w-3 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-slate-950 shadow ${
                balanceDanger ? 'bg-red-400' : 'bg-amber-300'
              }`}
              style={{ left: `${50 + hud.wheelLean * 46}%` }}
            />
          </div>

          <span className="w-12 text-right font-mono text-[10px] font-bold text-amber-300">
            {speedKmh} km/h
          </span>
        </div>
      </div>

      {/* Help Tips Popover (anchored above bottom control bar) */}
      {showTips && (
        <div className="pointer-events-auto fixed right-4 bottom-16 z-40 w-72 rounded-2xl border-2 border-dashed border-amber-500 bg-amber-50/95 p-3 text-slate-900 shadow-2xl">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[11px] font-black text-red-700">
              🖌️ 操作与玩法秘籍
            </span>
            <button
              onClick={() => setShowTips(false)}
              className="rounded p-0.5 text-slate-600 hover:bg-amber-200"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
          <p className="mt-1.5 text-[10px] leading-relaxed text-slate-700">
            • <strong>Q / E 双脚蹬轮：</strong>单按 Q 左脚、E 右脚，交替点按触发加速节奏，<strong>同时按住双脚狂奔</strong>！配合 WASD 转向救车。<br />
            • <strong>Space 蓄力跳：</strong>按住蓄满奶酪圆环，松手飞越旋涡液体与机关。<br />
            • <strong>公转 / 滑动锅铲：</strong>木质锅铲与切菜板会实时公转或往复滑动，抓准节奏登板会被稳稳带着走！<br />
            • <strong>炽热炉灶陷阱：</strong>避开发光的铸铁炉灶铁网，烫到会原地弹飞受损。<br />
            • <strong>瓷砖防溅背墙：</strong>高速斜切金色花纹瓷砖背墙即可触发贴墙滑行（Wall-Ride），按 Space 弹射跃向对墙！<br />
            • <strong>1–5 切座驾 / B 返回大厅：</strong>1–5 随时热切 5 种圆轮；B 键一键返回第 1 关瓷盆漩涡大厅。<br />
            • <strong>Tab / V 调参台：</strong>实时调整物理参数，并支持导入外部 <strong>.glb/.gltf</strong> 老鼠与轮子模型热替换！
          </p>
        </div>
      )}

      {/* Sleek Screenshot-Inspired Bottom Control Hints Bar */}
      <div className="pointer-events-auto fixed bottom-2.5 left-1/2 z-30 flex max-w-[calc(100vw-16px)] -translate-x-1/2 items-center gap-2 overflow-x-auto rounded-xl border border-white/10 bg-slate-950/66 px-3 py-1.5 text-[10px] font-semibold text-slate-200/95 shadow-lg backdrop-blur-md">
        <span className="flex shrink-0 items-center gap-1">
          <span
            className={`keycap !h-[18px] !min-w-[18px] !px-1 !text-[9px] ${
              leftFootActive ? 'keycap-active' : ''
            }`}
          >
            Q
          </span>
          <span
            className={`keycap !h-[18px] !min-w-[18px] !px-1 !text-[9px] ${
              rightFootActive ? 'keycap-active' : ''
            }`}
          >
            E
          </span>
          <span className="ml-0.5 whitespace-nowrap text-slate-300">
            左右脚蹬轮 / 双按狂奔
          </span>
        </span>

        <span className="h-3 w-px shrink-0 bg-white/15" />

        <span className="flex shrink-0 items-center gap-1">
          <span className="keycap !h-[18px] !min-w-0 !px-1.5 !text-[9px]">Space</span>
          <span className="whitespace-nowrap text-slate-300">蓄力跳</span>
        </span>

        <span className="h-3 w-px shrink-0 bg-white/15" />

        <button
          onClick={() => setDebugOpen((o) => !o)}
          className={`flex shrink-0 items-center gap-1 rounded px-1 py-0.5 transition ${
            debugOpen ? 'bg-amber-400/20 text-amber-200' : 'hover:bg-white/10 hover:text-amber-200'
          }`}
          title="打开/关闭调参台与 GLB 热替换 (Tab / V)"
        >
          <span
            className={`keycap !h-[18px] !min-w-0 !px-1.5 !text-[9px] ${
              debugOpen ? 'keycap-active' : ''
            }`}
          >
            Tab
          </span>
          <span className="whitespace-nowrap">调参台</span>
        </button>

        <span className="h-3 w-px shrink-0 bg-white/15" />

        <button
          onClick={triggerWheelToast}
          className="flex shrink-0 items-center gap-1 rounded px-1 py-0.5 transition hover:bg-white/10 hover:text-amber-200"
          title="按数字键 1–5 随时切换座驾"
        >
          <span className="keycap !h-[18px] !min-w-0 !px-1.5 !text-[9px]">1-5</span>
          <span className="whitespace-nowrap">切座驾</span>
        </button>

        <span className="h-3 w-px shrink-0 bg-white/15" />

        <button
          onClick={handleReturnToBuilding}
          className="flex shrink-0 items-center gap-1 rounded px-1 py-0.5 transition hover:bg-white/10 hover:text-amber-200"
          title="返回瓷盆漩涡大厅 (B)"
        >
          <span className="keycap !h-[18px] !min-w-[18px] !px-1 !text-[9px]">B</span>
          <span className="whitespace-nowrap">返回大厅</span>
        </button>

        <span className="h-3 w-px shrink-0 bg-white/15" />

        {/* Compact secondary utilities */}
        <span className="hidden shrink-0 items-center gap-1 text-slate-400 xl:flex">
          <span className="keycap !h-[16px] !min-w-0 !px-1 !text-[8px] !text-slate-300">
            WASD
          </span>
        </span>
        <button
          onClick={() => engineRef.current?.respawnAtCheckpoint()}
          className="flex shrink-0 items-center gap-0.5 rounded px-1 py-0.5 text-slate-300 transition hover:bg-white/10 hover:text-amber-300"
          title="回到检查点 (R)"
        >
          <RotateCcw className="h-3 w-3" />
          <span className="hidden sm:inline">R</span>
        </button>
        <button
          onClick={() => engineRef.current?.cycleCamera()}
          className="flex shrink-0 items-center gap-0.5 rounded px-1 py-0.5 text-slate-300 transition hover:bg-white/10 hover:text-amber-300"
          title="切换视角 (C)"
        >
          <Camera className="h-3 w-3" />
          <span className="hidden lg:inline">
            {hud.cameraMode === 'standard' ? '标准' : hud.cameraMode === 'close' ? '特写' : '广角'}
          </span>
        </button>
        <button
          onClick={() => setShowTips((s) => !s)}
          className={`flex shrink-0 items-center rounded px-1 py-0.5 transition hover:bg-white/10 ${
            showTips ? 'text-amber-300' : 'text-amber-300/85'
          }`}
          title="玩法提示"
        >
          <HelpCircle className="h-3.5 w-3.5" />
        </button>
      </div>

      {/* Right-side Physics Tuning Drawer with 5-wheel switcher & External GLB Hot-Swap */}
      {debugOpen && (
        <aside className="fixed top-14 right-4 bottom-14 z-40 flex w-76 flex-col overflow-hidden rounded-2xl border border-white/20 bg-slate-950/88 shadow-2xl backdrop-blur-lg">
          <div className="flex items-start justify-between gap-2 border-b border-slate-800 px-4 py-3">
            <div>
              <div className="flex items-center gap-2">
                <SlidersHorizontal className="h-3.5 w-3.5 text-amber-300" />
                <h3 className="text-sm font-black text-amber-300">物理调参台</h3>
              </div>
              <div className="mt-1 flex items-center gap-2">
                <GpuBackendBadge backend={hudExt.rendererBackend} compact />
                <span className="text-[10px] text-slate-400">Tab / V 开关</span>
              </div>
            </div>
            <button
              onClick={() => setDebugOpen(false)}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-4 py-3">
            {/* External GLB Asset Hot-Swap */}
            <div className="mb-4 rounded-xl border border-amber-400/25 bg-slate-900/75 p-2.5">
              <div className="mb-2 flex items-center gap-1.5 text-[10px] font-bold tracking-wider text-amber-300 uppercase">
                <Box className="h-3 w-3" />
                <span>外部 GLB 资产热替换</span>
              </div>

              {/* Mouse GLB */}
              <div className="mb-2">
                <div className="mb-1 flex items-center justify-between text-[10px]">
                  <span className="font-semibold text-slate-200">自定义老鼠 GLB</span>
                  <span className="max-w-[130px] truncate font-mono text-[9px] text-slate-400">
                    {mouseGlbLoading ? '加载中…' : activeMouseName ?? '内置毛绒鼠'}
                  </span>
                </div>
                <input
                  ref={mouseFileInputRef}
                  type="file"
                  accept=".glb,.gltf"
                  className="hidden"
                  onChange={handleUploadMouseGlb}
                />
                <div className="flex gap-1.5">
                  <button
                    onClick={() => mouseFileInputRef.current?.click()}
                    disabled={mouseGlbLoading}
                    className="flex flex-1 items-center justify-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2 py-1 text-[10px] font-bold text-slate-100 transition hover:border-amber-400/60 hover:text-amber-300 disabled:opacity-50"
                  >
                    <Upload className="h-3 w-3" />
                    <span>选择 .glb/.gltf</span>
                  </button>
                  <button
                    onClick={handleResetMouseGlb}
                    className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-[10px] font-bold text-slate-300 transition hover:border-slate-500 hover:text-white"
                    title="恢复内置程序化毛绒鼠"
                  >
                    重置
                  </button>
                </div>
                {mouseGlbError && (
                  <p className="mt-1 text-[9px] font-medium text-rose-400">{mouseGlbError}</p>
                )}
              </div>

              {/* Wheel GLB */}
              <div>
                <div className="mb-1 flex items-center justify-between text-[10px]">
                  <span className="font-semibold text-slate-200">自定义轮子 GLB</span>
                  <span className="max-w-[130px] truncate font-mono text-[9px] text-slate-400">
                    {wheelGlbLoading ? '加载中…' : activeWheelName ?? '内置座驾轮'}
                  </span>
                </div>
                <input
                  ref={wheelFileInputRef}
                  type="file"
                  accept=".glb,.gltf"
                  className="hidden"
                  onChange={handleUploadWheelGlb}
                />
                <div className="flex gap-1.5">
                  <button
                    onClick={() => wheelFileInputRef.current?.click()}
                    disabled={wheelGlbLoading}
                    className="flex flex-1 items-center justify-center gap-1 rounded-lg border border-slate-700 bg-slate-800 px-2 py-1 text-[10px] font-bold text-slate-100 transition hover:border-amber-400/60 hover:text-amber-300 disabled:opacity-50"
                  >
                    <Upload className="h-3 w-3" />
                    <span>选择 .glb/.gltf</span>
                  </button>
                  <button
                    onClick={handleResetWheelGlb}
                    className="rounded-lg border border-slate-700 bg-slate-900 px-2 py-1 text-[10px] font-bold text-slate-300 transition hover:border-slate-500 hover:text-white"
                    title="恢复内置座驾圆轮"
                  >
                    重置
                  </button>
                </div>
                {wheelGlbError && (
                  <p className="mt-1 text-[9px] font-medium text-rose-400">{wheelGlbError}</p>
                )}
              </div>
            </div>

            {/* Live Wheel Switcher */}
            <div className="mb-4">
              <div className="mb-1.5 flex items-center justify-between text-[10px] font-bold tracking-wider text-slate-400 uppercase">
                <span>切换座驾圆轮</span>
                <span className="font-mono text-[9px] text-slate-500">1–5 快捷键</span>
              </div>
              <div className="grid grid-cols-1 gap-1">
                {WHEEL_ORDER.map((wid, idx) => {
                  const spec = WHEEL_SPECS[wid];
                  const active = hud.wheelId === wid;
                  return (
                    <button
                      key={wid}
                      onClick={() => handleSelectWheel(wid, true)}
                      className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left text-[11px] font-bold transition ${
                        active
                          ? 'border-amber-400 bg-amber-400/20 text-amber-200'
                          : 'border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-600'
                      }`}
                    >
                      <span className="inline-flex h-4 w-4 shrink-0 items-center justify-center rounded bg-white/10 font-mono text-[9px] text-slate-200">
                        {idx + 1}
                      </span>
                      <span
                        className="h-2.5 w-2.5 shrink-0 rounded-full"
                        style={{ backgroundColor: spec.accentColor }}
                      />
                      <span className="truncate">{spec.name}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Presets */}
            <div className="mb-1.5 text-[10px] font-bold tracking-wider text-slate-400 uppercase">
              物理预设
            </div>
            <div className="grid grid-cols-3 gap-1.5">
              {(Object.keys(TUNING_PRESETS) as Array<keyof typeof TUNING_PRESETS>).map((key) => (
                <button
                  key={key}
                  onClick={() => applyPreset(key)}
                  className="rounded-lg border border-slate-700 bg-slate-900 px-1.5 py-2 text-center text-[10px] font-bold text-slate-200 transition hover:border-amber-400/60 hover:text-amber-300"
                  title={TUNING_PRESETS[key].desc}
                >
                  {TUNING_PRESETS[key].label}
                </button>
              ))}
            </div>

            {/* Sliders */}
            <div className="mt-4 space-y-3">
              {SLIDER_DEFS.map((def) => (
                <div key={def.key}>
                  <div className="mb-1 flex items-center justify-between text-[11px]">
                    <span className="font-semibold text-slate-300">{def.label}</span>
                    <span className="font-mono font-bold text-amber-300">
                      {tuning[def.key].toFixed(2)}×
                    </span>
                  </div>
                  <input
                    type="range"
                    className="tuning-slider"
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
              ))}
            </div>
          </div>

          <div className="border-t border-slate-800 p-3">
            <button
              onClick={() => setTuning({ ...DEFAULT_TUNING })}
              className="flex w-full items-center justify-center gap-1.5 rounded-xl bg-slate-800 py-2 text-xs font-bold text-slate-200 transition hover:bg-slate-700"
            >
              <RotateCcw className="h-3.5 w-3.5" />
              <span>重置默认参数</span>
            </button>
          </div>
        </aside>
      )}

      {/* Intro Card (compact translucent sitting cleanly above lean bar + bottom hints) */}
      {hud.phase === 'intro' && (
        <div className="pointer-events-none fixed inset-x-0 bottom-26 z-30 flex justify-center px-4">
          <div className="pointer-events-auto w-full max-w-md rounded-3xl border border-white/25 bg-slate-950/68 p-5 text-center shadow-2xl backdrop-blur-md">
            <div className="inline-flex flex-wrap items-center justify-center gap-1.5 rounded-full bg-amber-400/25 px-3 py-0.5 text-[11px] font-bold text-amber-200 ring-1 ring-amber-300/40">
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
                  <span className="tracking-wider text-amber-300" title="关卡难度">
                    {currentDifficultyLabel}
                  </span>
                </>
              )}
            </div>
            <h2 className="mt-2 text-xl font-black text-white">{currentLevel.title}</h2>
            <p className="mt-1 text-xs text-amber-200/90">{currentLevel.subtitle}</p>
            <p className="mt-2 text-[11px] italic text-slate-200/85">{currentLevel.loreQuote}</p>

            {currentRecord?.completed && (
              <div className="mt-2.5 inline-flex items-center gap-2 rounded-lg bg-emerald-500/20 px-3 py-0.5 text-[11px] font-bold text-emerald-200">
                <Trophy className="h-3.5 w-3.5" />
                <span>
                  最佳纪录：{formatDurationMs(currentRecord.bestTimeMs)} · 倾倒{' '}
                  {currentRecord.bestFalls} 次
                </span>
              </div>
            )}

            <button
              onClick={() => engineRef.current?.startPlaying()}
              className="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-amber-400 via-yellow-300 to-orange-400 py-2.5 text-sm font-black text-slate-950 shadow-lg shadow-amber-500/30 transition hover:brightness-105 active:scale-[0.98]"
            >
              <Play className="h-4 w-4 fill-current" />
              <span>开始滚动 (Q / E / W / Space)</span>
            </button>
          </div>
        </div>
      )}

      {/* Tip-Over / Fell-Off Meme Toast */}
      {(hud.phase === 'tipped_over' || hud.phase === 'fell_off') && (
        <div className="pointer-events-none fixed inset-x-0 top-32 z-40 flex justify-center px-4">
          <div className="animate-wipeout-pop rounded-2xl border-3 border-amber-300 bg-slate-950/88 px-6 py-2.5 text-center shadow-2xl">
            <div className="text-lg font-black tracking-tight text-yellow-300 sm:text-xl">
              {hud.wipeoutMessage}
            </div>
            <div className="mt-0.5 text-[10px] font-bold text-slate-300">
              {hud.phase === 'tipped_over' ? '奶酪轮原地扶正中…' : '正在检查点重生…'}
            </div>
          </div>
        </div>
      )}

      {/* Level Clear / All Clear Modal */}
      {(hud.phase === 'level_clear' || hud.phase === 'all_clear') && (
        <div className="fixed inset-0 z-40 flex items-center justify-center bg-slate-950/45 p-4 backdrop-blur-sm">
          <div className="w-full max-w-md rounded-3xl border-2 border-yellow-300/80 bg-slate-900/94 p-7 text-center shadow-2xl">
            <div className="mx-auto flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-yellow-300 to-amber-500 text-slate-950 shadow-lg">
              <Trophy className="h-8 w-8" />
            </div>
            <h2 className="mt-4 text-2xl font-black text-white">
              {hud.phase === 'all_clear' ? '🎉 征服 WebGPU 厨房奥德赛！' : '关卡突破！'}
            </h2>
            <p className="mt-1 text-xs font-semibold text-amber-300">
              {hud.phase === 'all_clear'
                ? '你已通关全部 5 座高难室内厨房奇观，正式加冕盛宴厨神鼠王！'
                : `${currentLevel.title} 已完成`}
            </p>

            <div className="mt-5 grid grid-cols-3 gap-2.5 rounded-2xl border border-slate-800 bg-slate-950/70 p-4">
              <div>
                <div className="text-[10px] font-bold text-slate-400">用时</div>
                <div className="mt-1 font-mono text-base font-black text-amber-300">
                  {formatDurationMs(hud.elapsedMs)}
                </div>
              </div>
              <div>
                <div className="text-[10px] font-bold text-slate-400">奶酪</div>
                <div className="mt-1 font-mono text-base font-black text-yellow-300">
                  {hud.collectedCount}/{hud.totalCollectibles}
                </div>
              </div>
              <div>
                <div className="text-[10px] font-bold text-slate-400">失误</div>
                <div className="mt-1 font-mono text-base font-black text-rose-400">
                  {hud.falls} 次
                </div>
              </div>
            </div>

            <div className="mt-5 flex flex-col gap-2.5">
              {hud.phase === 'level_clear' && LEVELS[hud.levelIndex + 1] && (
                <button
                  onClick={() => handleSelectLevel(hud.levelIndex + 1)}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-amber-400 to-yellow-300 py-3 text-sm font-black text-slate-950 transition hover:brightness-105"
                >
                  <span>下一关：{LEVELS[hud.levelIndex + 1].title}</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
              )}
              <button
                onClick={() => engineRef.current?.loadLevel(hud.levelIndex, false)}
                className="flex w-full items-center justify-center gap-2 rounded-xl border border-slate-700 bg-slate-800 py-2.5 text-sm font-bold text-slate-100 transition hover:bg-slate-700"
              >
                <RotateCcw className="h-4 w-4" />
                <span>再刷一次冲纪录</span>
              </button>
              <button
                onClick={onExit}
                className="rounded-xl py-2 text-xs font-semibold text-slate-400 transition hover:text-white"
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
