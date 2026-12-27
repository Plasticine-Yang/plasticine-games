import { useEffect, useRef, useState } from 'react';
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
} from 'lucide-react';
import type { GameShellProps } from '../../shared/types';
import { formatDurationMs, useGamesStore } from '../../shared/store';
import { RollyEngine } from './engine';
import { LEVELS, WHEEL_ORDER, WHEEL_SPECS } from './levels';
import {
  DEFAULT_TUNING,
  TUNING_PRESETS,
  type HudSnapshot,
  type PhysicsTuning,
  type WheelId,
} from './types';

const INITIAL_HUD: HudSnapshot = {
  levelIndex: 0,
  wheelId: 'rolly_cheese',
  phase: 'intro',
  speed: 0,
  maxSpeed: 15.6,
  wheelLean: 0,
  balanceZ: 0,
  jumpCharge: 0,
  isGrounded: true,
  isWallRiding: false,
  wallSide: 0,
  checkpointIndex: -1,
  totalCheckpoints: 2,
  collectedCount: 0,
  totalCollectibles: 6,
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

const LEVEL_SHORT_NAMES = ['云端初体验', '云海栈道', '落日弧墙', '高空漂移', '主厨云顶'];

export function RollyGame({ paused, onExit }: GameShellProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const engineRef = useRef<RollyEngine | null>(null);

  const [hud, setHud] = useState<HudSnapshot>(INITIAL_HUD);
  const [tuning, setTuning] = useState<PhysicsTuning>({ ...DEFAULT_TUNING });
  const [debugOpen, setDebugOpen] = useState(false);
  const [showTips, setShowTips] = useState(false);

  const rollyRecords = useGamesStore((s) => s.rollyRecords);
  const recordRollyWin = useGamesStore((s) => s.recordRollyWin);
  const incrementRollyFalls = useGamesStore((s) => s.incrementRollyFalls);

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;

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

    void engine.init(0).then(() => {
      if (cancelled) {
        engine.dispose();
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
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;
      if (e.code === 'KeyV') {
        setDebugOpen((o) => !o);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const currentLevel = LEVELS[hud.levelIndex];
  const currentWheel = WHEEL_SPECS[hud.wheelId];
  const currentRecord = rollyRecords[hud.levelIndex];
  const leanAbs = Math.min(1, Math.abs(hud.wheelLean));
  const balanceDanger = leanAbs > 0.72;
  const speedKmh = Math.round(hud.speed * 3.6);

  const handleSelectLevel = (idx: number) => {
    engineRef.current?.loadLevel(idx, true);
  };

  const handleSelectWheel = (wheelId: WheelId) => {
    engineRef.current?.setWheel(wheelId);
  };

  const applyPreset = (key: keyof typeof TUNING_PRESETS) => {
    setTuning({ ...TUNING_PRESETS[key].tuning });
  };

  return (
    <div className="relative h-full w-full overflow-hidden bg-[#dce5f0]">
      {/* 3D WebGL Canvas Mount */}
      <div ref={containerRef} className="h-full w-full" />

      {/* Top-center warm frosted HUD */}
      <div className="pointer-events-none fixed top-3 left-1/2 z-30 flex -translate-x-1/2 flex-col items-center gap-1.5">
        <div className="pointer-events-auto flex flex-wrap items-center justify-center gap-2 rounded-2xl border border-slate-900/10 bg-slate-950/68 px-3.5 py-1.5 text-xs shadow-lg backdrop-blur-md">
          <span
            className="h-2.5 w-2.5 rounded-full ring-1 ring-white/40"
            style={{ backgroundColor: currentWheel.accentColor }}
          />
          <span className="font-black text-white">{currentLevel.title}</span>
          <span className="h-3.5 w-px bg-white/20" />
          <span className="font-mono font-bold text-amber-300">
            {formatDurationMs(hud.elapsedMs)}
          </span>
          <span className="flex items-center gap-1 font-mono font-bold text-yellow-300" title="已收集奶酪块">
            <span>🧀</span>
            {hud.collectedCount}/{hud.totalCollectibles}
          </span>
          <span className="flex items-center gap-1 font-mono font-bold text-rose-300" title="倾倒/坠落次数">
            <Skull className="h-3.5 w-3.5" />
            {hud.falls}
          </span>
          <span className="hidden items-center gap-1 font-semibold text-emerald-300 sm:flex">
            <Flag className="h-3 w-3" />
            {Math.max(0, hud.checkpointIndex + 1)}/{hud.totalCheckpoints}
          </span>
        </div>

        {/* 5-level switcher pills */}
        <div className="pointer-events-auto flex items-center gap-1 rounded-xl border border-slate-900/10 bg-slate-950/55 p-1 backdrop-blur-md">
          {LEVELS.map((lvl) => {
            const active = lvl.index === hud.levelIndex;
            const done = rollyRecords[lvl.index]?.completed;
            return (
              <button
                key={lvl.id}
                onClick={() => handleSelectLevel(lvl.index)}
                className={`flex items-center gap-1 rounded-lg px-2 py-0.5 text-[10px] font-bold transition ${
                  active
                    ? 'bg-amber-400 text-slate-950 shadow-sm'
                    : 'text-slate-100/90 hover:bg-white/15'
                }`}
                title={`${lvl.title} · ${WHEEL_SPECS[lvl.wheelId].name}`}
              >
                <span>{lvl.index + 1}</span>
                <span className="hidden sm:inline">{LEVEL_SHORT_NAMES[lvl.index]}</span>
                {done && <Trophy className={`h-2.5 w-2.5 ${active ? 'text-slate-950' : 'text-emerald-300'}`} />}
              </button>
            );
          })}
        </div>

        {/* Slim course progress bar */}
        <div className="h-1 w-56 overflow-hidden rounded-full bg-slate-950/35 ring-1 ring-white/25">
          <div
            className="h-full rounded-full bg-gradient-to-r from-amber-400 via-yellow-300 to-emerald-400 transition-all duration-100"
            style={{ width: `${hud.progressPct}%` }}
          />
        </div>
      </div>

      {/* Bottom-left minimal keycaps & optional MS-Paint tip */}
      <div className="pointer-events-none fixed bottom-4 left-4 z-30 flex flex-col items-start gap-2">
        {showTips && (
          <div className="pointer-events-auto w-60 rounded-2xl border-2 border-dashed border-amber-500 bg-amber-50/95 p-2.5 text-slate-900 shadow-xl">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[11px] font-black text-red-700">
                🖌️ 倾角救车 &amp; 贴墙秘籍
              </span>
              <button
                onClick={() => setShowTips(false)}
                className="rounded p-0.5 text-slate-600 hover:bg-amber-200"
              >
                <X className="h-3.5 w-3.5" />
              </button>
            </div>
            <p className="mt-1.5 text-[10px] leading-relaxed text-slate-700">
              • 奶酪轮会随转向<strong>真实倾倒</strong>，快歪时立刻反打 A/D 救车！<br />
              • 就算原地倒下也会<strong>自动弹起</strong>，不用重跑。<br />
              • 第 3~5 关高速斜切<strong>黄红条纹木墙</strong>可触发贴墙滑行！
            </p>
          </div>
        )}

        <div className="pointer-events-auto flex flex-wrap items-center gap-1.5 rounded-xl border border-slate-900/10 bg-slate-950/62 px-2.5 py-1.5 text-[10px] font-semibold text-slate-100 shadow-lg backdrop-blur-md">
          <span className="flex items-center gap-1">
            <span className="keycap !h-4 !min-w-0 !px-1 !text-[9px]">WASD</span>
            <span className="hidden xl:inline">蹬轮压弯</span>
          </span>
          <span className="flex items-center gap-1">
            <span className="keycap !h-4 !min-w-0 !px-1 !text-[9px]">Space</span>
            <span className="hidden xl:inline">蓄力跳</span>
          </span>
          <button
            onClick={() => engineRef.current?.respawnAtCheckpoint()}
            className="flex items-center gap-1 rounded px-1 py-0.5 transition hover:bg-white/15 hover:text-amber-300"
            title="回到检查点 (R)"
          >
            <RotateCcw className="h-3 w-3" /> R
          </button>
          <button
            onClick={() => engineRef.current?.cycleCamera()}
            className="flex items-center gap-1 rounded px-1 py-0.5 transition hover:bg-white/15 hover:text-amber-300"
            title="切换视角 (C)"
          >
            <Camera className="h-3 w-3" />
            <span className="hidden lg:inline">
              {hud.cameraMode === 'standard' ? '标准' : hud.cameraMode === 'close' ? '特写' : '广角'}
            </span>
          </button>
          <button
            onClick={() => setShowTips((s) => !s)}
            className="flex items-center gap-1 rounded px-1 py-0.5 text-amber-300 transition hover:bg-white/15"
            title="玩法提示"
          >
            <HelpCircle className="h-3 w-3" />
          </button>
        </div>
      </div>

      {/* Bottom-center sleek Lean Balance & Charge Jump bar */}
      <div className="pointer-events-none fixed bottom-4 left-1/2 z-30 flex -translate-x-1/2 flex-col items-center gap-1.5">
        {hud.isWallRiding && (
          <div className="animate-wall-glow flex items-center gap-1.5 rounded-full bg-amber-400 px-4 py-1 text-xs font-black tracking-wider text-slate-950 shadow-lg">
            <Flame className="h-4 w-4 fill-red-600 text-red-600" />
            <span>WALL-RIDE! 按 Space 弹射跳墙</span>
          </div>
        )}

        <div
          className={`flex flex-col items-center gap-1.5 rounded-2xl border bg-slate-950/66 px-4 py-2 shadow-xl backdrop-blur-md ${
            balanceDanger ? 'animate-hazard-pulse border-red-400' : 'border-white/15'
          }`}
        >
          <div className="flex w-60 items-center justify-between text-[10px] font-bold">
            <span className={balanceDanger ? 'text-red-300' : 'text-slate-200'}>
              {balanceDanger ? '⚠️ 快倒了！反打 A/D' : '倾角平衡'}
            </span>
            <span className="font-mono text-amber-300">{speedKmh} km/h</span>
          </div>

          <div className="relative h-2.5 w-60 overflow-hidden rounded-full bg-slate-800/90 ring-1 ring-white/15">
            <div className="absolute inset-y-0 left-[26%] right-[26%] bg-emerald-400/25" />
            <div className="absolute inset-y-0 left-0 w-[14%] bg-red-500/45" />
            <div className="absolute inset-y-0 right-0 w-[14%] bg-red-500/45" />
            <div className="absolute inset-y-0 left-1/2 w-0.5 -translate-x-1/2 bg-white/60" />
            <div
              className={`absolute top-1/2 h-3.5 w-3.5 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-slate-950 shadow ${
                balanceDanger ? 'bg-red-400' : 'bg-amber-300'
              }`}
              style={{ left: `${50 + hud.wheelLean * 46}%` }}
            />
          </div>

          <div className="flex w-60 items-center gap-2">
            <span className="w-10 text-[9px] font-bold text-slate-300">蓄力跳</span>
            <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-800/90">
              <div
                className="h-full rounded-full bg-gradient-to-r from-sky-300 via-amber-300 to-rose-400 transition-all duration-75"
                style={{ width: `${Math.round(hud.jumpCharge * 100)}%` }}
              />
            </div>
          </div>
        </div>
      </div>

      {/* Bottom-right Vibe Debug toggle */}
      <div className="pointer-events-auto fixed right-4 bottom-4 z-30">
        <button
          onClick={() => setDebugOpen((o) => !o)}
          className={`flex items-center gap-2 rounded-xl border px-3.5 py-2 text-xs font-black shadow-lg backdrop-blur-md transition ${
            debugOpen
              ? 'border-amber-300 bg-amber-400 text-slate-950'
              : 'border-slate-900/10 bg-slate-950/66 text-amber-300 hover:bg-slate-950/82'
          }`}
        >
          <SlidersHorizontal className="h-4 w-4" />
          <span>Vibe 调参台</span>
          <span className="keycap !h-4 !min-w-0 !px-1 !text-[9px]">V</span>
        </button>
      </div>

      {/* Right-side Vibe Debug Drawer with 5-wheel live switcher! */}
      {debugOpen && (
        <aside className="fixed top-16 right-4 bottom-16 z-40 flex w-72 flex-col overflow-hidden rounded-2xl border border-white/20 bg-slate-950/88 shadow-2xl backdrop-blur-lg">
          <div className="flex items-center justify-between border-b border-slate-800 px-4 py-3">
            <div>
              <h3 className="text-sm font-black text-amber-300">🎛️ Vibe 物理调参台</h3>
              <p className="text-[10px] text-slate-400">实时换轮子 · 实时改物理手感</p>
            </div>
            <button
              onClick={() => setDebugOpen(false)}
              className="rounded-lg p-1 text-slate-400 hover:bg-slate-800 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-4 py-3">
            {/* Live Wheel Switcher */}
            <div className="mb-4">
              <div className="mb-1.5 text-[10px] font-bold tracking-wider text-slate-400 uppercase">
                切换座驾圆轮
              </div>
              <div className="grid grid-cols-1 gap-1">
                {WHEEL_ORDER.map((wid) => {
                  const spec = WHEEL_SPECS[wid];
                  const active = hud.wheelId === wid;
                  return (
                    <button
                      key={wid}
                      onClick={() => handleSelectWheel(wid)}
                      className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-left text-[11px] font-bold transition ${
                        active
                          ? 'border-amber-400 bg-amber-400/20 text-amber-200'
                          : 'border-slate-800 bg-slate-900/70 text-slate-300 hover:border-slate-600'
                      }`}
                    >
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
                    className="vibe-slider"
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

      {/* Intro Card (compact translucent so the gorgeous sunny sky scene shines through!) */}
      {hud.phase === 'intro' && (
        <div className="pointer-events-none fixed inset-x-0 bottom-24 z-30 flex justify-center px-4">
          <div className="pointer-events-auto w-full max-w-md rounded-3xl border border-white/25 bg-slate-950/68 p-5 text-center shadow-2xl backdrop-blur-md">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/25 px-3 py-0.5 text-[11px] font-bold text-amber-200 ring-1 ring-amber-300/40">
              <span>第 {currentLevel.index + 1} / {LEVELS.length} 关</span>
              <span>·</span>
              <span>{currentWheel.name}</span>
            </div>
            <h2 className="mt-2 text-xl font-black text-white">{currentLevel.title}</h2>
            <p className="mt-1 text-xs text-amber-200/90">{currentLevel.subtitle}</p>
            <p className="mt-2 text-[11px] italic text-slate-200/85">{currentLevel.loreQuote}</p>

            {currentRecord?.completed && (
              <div className="mt-2.5 inline-flex items-center gap-2 rounded-lg bg-emerald-500/20 px-3 py-0.5 text-[11px] font-bold text-emerald-200">
                <Trophy className="h-3.5 w-3.5" />
                <span>
                  最佳纪录：{formatDurationMs(currentRecord.bestTimeMs)} · 倾倒 {currentRecord.bestFalls} 次
                </span>
              </div>
            )}

            <button
              onClick={() => engineRef.current?.startPlaying()}
              className="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-amber-400 via-yellow-300 to-orange-400 py-2.5 text-sm font-black text-slate-950 shadow-lg shadow-amber-500/30 transition hover:brightness-105 active:scale-[0.98]"
            >
              <Play className="h-4 w-4 fill-current" />
              <span>开始滚动 (W / Space)</span>
            </button>
          </div>
        </div>
      )}

      {/* Tip-Over / Fell-Off Meme Toast */}
      {(hud.phase === 'tipped_over' || hud.phase === 'fell_off') && (
        <div className="pointer-events-none fixed inset-x-0 top-28 z-40 flex justify-center px-4">
          <div className="animate-wipeout-pop rounded-2xl border-3 border-amber-300 bg-slate-950/88 px-6 py-2.5 text-center shadow-2xl">
            <div className="text-lg font-black tracking-tight text-yellow-300 sm:text-xl">
              {hud.wipeoutMessage}
            </div>
            <div className="mt-0.5 text-[10px] font-bold text-slate-300">
              {hud.phase === 'tipped_over' ? '奶酪轮原地扶正中…' : '正在云端检查点重生…'}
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
              {hud.phase === 'all_clear' ? '🎉 加冕云顶厨神鼠王！' : '关卡突破！'}
            </h2>
            <p className="mt-1 text-xs font-semibold text-amber-300">
              {hud.phase === 'all_clear'
                ? '你已征服全部 5 座云端木板赛道！'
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
                <div className="mt-1 font-mono text-base font-black text-rose-400">{hud.falls} 次</div>
              </div>
            </div>

            <div className="mt-5 flex flex-col gap-2.5">
              {hud.phase === 'level_clear' && (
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
