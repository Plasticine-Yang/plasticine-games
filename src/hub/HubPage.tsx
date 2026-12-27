import { useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import {
  Check,
  Clock,
  Gamepad2,
  HelpCircle,
  LayoutGrid,
  List,
  Play,
  Search,
  Trophy,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import { GAME_REGISTRY } from '../games/registry';
import { LEVELS, WHEEL_ORDER, WHEEL_SPECS } from '../games/rolly-wheel/levels';
import type { WheelId } from '../games/rolly-wheel/types';
import { soundFX } from '../shared/audio';
import { formatDurationMs, useGamesStore } from '../shared/store';
import { GameCard } from './GameCard';
import { LaunchDock } from './LaunchDock';
import { TelemetryDialCard } from './TelemetryDialCard';

type FilterGenre = '全部' | '3D 物理跑酷' | '即将上线';
type ViewMode = 'grid' | 'list';

const LEVEL_SHORT_NAMES = [
  '瓷盆漩涡',
  '浓咖回廊',
  '烘焙飞墙',
  '酒窖飘移',
  '盛宴锅塔',
];

const EASE_OUT = 'cubic-bezier(0.22, 1, 0.36, 1)';
const SPRING = 'cubic-bezier(0.34, 1.18, 0.64, 1)';

const KEYBINDS = [
  { key: 'Q / E', desc: '左右脚交替蹬轮（双按全速狂奔）' },
  { key: 'W A S D / 方向键', desc: '前后驱动 / 转向压弯 / 反打救车' },
  { key: 'Space', desc: '按住蓄力，松开跳跃 / 贴墙弹射跳' },
  { key: '1 – 5', desc: '实时快捷切换 5 种座驾圆轮' },
  { key: 'Tab / V', desc: '开关物理调参台与本地 GLB 热替换面板' },
  { key: 'B / R / C', desc: '回大厅第 1 关 / 回到检查点 / 切视角' },
  { key: 'Esc', desc: '暂停游戏或返回主导航页' },
];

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

function WheelMiniIcon({ id }: { id: WheelId }) {
  switch (id) {
    case 'rolly_cheese':
      return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
          <circle cx="12" cy="12" r="8.5" />
          <circle cx="9.5" cy="9.5" r="1.4" fill="currentColor" stroke="none" />
          <circle cx="15" cy="13.5" r="1.6" fill="currentColor" stroke="none" />
        </svg>
      );
    case 'donut':
      return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
          <circle cx="12" cy="12" r="8.5" />
          <circle cx="12" cy="12" r="3" />
        </svg>
      );
    case 'cookie_tin':
      return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
          <circle cx="12" cy="12" r="8.5" />
          <circle cx="12" cy="12" r="5" strokeDasharray="3 2.5" />
        </svg>
      );
    case 'bottle_cap':
      return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
          <path d="M12 3l2.2 2 2.9-.5.9 2.8 2.6 1.5-.8 2.9.8 2.9-2.6 1.5-.9 2.8-2.9-.5L12 21l-2.2-2-2.9.5-.9-2.8-2.6-1.5.8-2.9-.8-2.9L6 7.9l.9-2.8 2.9.5L12 3z" />
        </svg>
      );
    case 'red_wax_cheese':
      return (
        <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.9" aria-hidden="true">
          <circle cx="12" cy="12" r="9" />
          <circle cx="12" cy="12" r="5.5" />
          <circle cx="12" cy="12" r="1.6" fill="currentColor" stroke="none" />
        </svg>
      );
  }
}

export function HubPage() {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const [genre, setGenre] = useState<FilterGenre>('全部');
  const [viewMode, setViewMode] = useState<ViewMode>('grid');
  const [selectedLevelIdx, setSelectedLevelIdx] = useState(0);
  const [selectedWheelId, setSelectedWheelId] = useState<WheelId>(LEVELS[0].wheelId);
  const [isDefaultWheel, setIsDefaultWheel] = useState(true);

  const muted = useGamesStore((s) => s.muted);
  const toggleMute = useGamesStore((s) => s.toggleMute);
  const rollyRecords = useGamesStore((s) => s.rollyRecords);
  const rollyTotalFalls = useGamesStore((s) => s.rollyTotalFalls);

  const catalogGridRef = useRef<HTMLDivElement | null>(null);
  const flipRectsRef = useRef<Map<string, DOMRect> | null>(null);
  const dialogRef = useRef<HTMLDialogElement | null>(null);

  const totalCleared = useMemo(
    () => Object.values(rollyRecords).filter((r) => r.completed).length,
    [rollyRecords]
  );

  const filteredGames = useMemo(() => {
    const q = query.trim().toLowerCase();
    return GAME_REGISTRY.filter((g) => {
      const matchGenre = genre === '全部' || g.genre === genre;
      const matchQuery =
        !q ||
        g.title.toLowerCase().includes(q) ||
        g.englishTitle.toLowerCase().includes(q) ||
        g.tagline.toLowerCase().includes(q) ||
        g.engineTag.toLowerCase().includes(q);
      return matchGenre && matchQuery;
    });
  }, [genre, query]);

  const showDialCard = query.trim() === '' && genre !== '即将上线';
  const playHref = `/play/rolly-wheel?level=${selectedLevelIdx}&wheel=${selectedWheelId}`;

  // True WAAPI FLIP layout transition when toggling grid <-> list
  const switchViewMode = (nextMode: ViewMode) => {
    if (viewMode === nextMode) return;
    const grid = catalogGridRef.current;
    if (grid && !prefersReducedMotion()) {
      const rects = new Map<string, DOMRect>();
      grid.querySelectorAll<HTMLElement>('.yh-catalog-item').forEach((card) => {
        card.getAnimations().forEach((anim) => anim.cancel());
        const id = card.dataset.cardId;
        if (id) {
          rects.set(id, card.getBoundingClientRect());
        }
      });
      flipRectsRef.current = rects;
    } else {
      flipRectsRef.current = null;
    }
    setViewMode(nextMode);
  };

  useLayoutEffect(() => {
    const firstRects = flipRectsRef.current;
    flipRectsRef.current = null;
    if (!firstRects || prefersReducedMotion()) return;
    const grid = catalogGridRef.current;
    if (!grid) return;

    grid.querySelectorAll<HTMLElement>('.yh-catalog-item').forEach((card) => {
      const id = card.dataset.cardId;
      if (!id) return;
      const first = firstRects.get(id);
      if (!first) return;
      const last = card.getBoundingClientRect();
      if (!last.width || !last.height) return;

      const dx = first.left - last.left;
      const dy = first.top - last.top;
      const sx = first.width / last.width;
      const sy = first.height / last.height;

      if (
        Math.abs(dx) < 0.5 &&
        Math.abs(dy) < 0.5 &&
        Math.abs(sx - 1) < 0.01 &&
        Math.abs(sy - 1) < 0.01
      ) {
        return;
      }

      card.animate(
        [
          {
            transform: `translate(${dx.toFixed(1)}px, ${dy.toFixed(1)}px) scale(${sx.toFixed(4)}, ${sy.toFixed(4)})`,
            transformOrigin: 'top left',
          },
          {
            transform: 'none',
            transformOrigin: 'top left',
          },
        ],
        {
          duration: 480,
          easing: EASE_OUT,
        }
      );
    });
  }, [viewMode]);

  const handleSelectLevel = (idx: number) => {
    setSelectedLevelIdx(idx);
    if (isDefaultWheel) {
      setSelectedWheelId(LEVELS[idx]?.wheelId ?? 'red_wax_cheese');
    }
  };

  const handleSelectWheel = (wheelId: WheelId) => {
    setIsDefaultWheel(false);
    setSelectedWheelId(wheelId);
  };

  const handleUseDefaultWheel = () => {
    setIsDefaultWheel(true);
    setSelectedWheelId(LEVELS[selectedLevelIdx]?.wheelId ?? 'red_wax_cheese');
  };

  const handleCycleWheel = () => {
    const idx = WHEEL_ORDER.indexOf(selectedWheelId);
    const next = WHEEL_ORDER[(idx + 1) % WHEEL_ORDER.length];
    handleSelectWheel(next);
  };

  const handleLaunch = () => {
    navigate(playHref);
  };

  const handleToggleMute = () => {
    soundFX.unlock();
    toggleMute();
  };

  const openGuideDialog = () => {
    dialogRef.current?.showModal();
  };

  const closeGuideDialog = () => {
    dialogRef.current?.close();
  };

  const railFilters: Array<{ value: FilterGenre; label: string; icon: typeof LayoutGrid }> = [
    { value: '全部', label: '全部游戏', icon: LayoutGrid },
    { value: '3D 物理跑酷', label: '3D 物理跑酷', icon: Gamepad2 },
    { value: '即将上线', label: '即将上线槽位', icon: Clock },
  ];

  return (
    <div className="yh-stage">
      <div className="yh-shell">
        {/* Left Forest Icon Rail */}
        <aside className="yh-rail" aria-label="游戏分类导航">
          <div className="yh-logo-mark" aria-label="Plasticine Games">
            <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <circle cx="12" cy="7" r="2.6" />
              <circle cx="7.4" cy="10.4" r="2.6" />
              <circle cx="16.6" cy="10.4" r="2.6" />
              <circle cx="9.2" cy="16" r="2.6" />
              <circle cx="14.8" cy="16" r="2.6" />
            </svg>
          </div>

          <nav className="yh-rail-nav" aria-label="按类型筛选">
            {railFilters.map(({ value, label, icon: Icon }) => {
              const active = genre === value;
              return (
                <button
                  key={value}
                  type="button"
                  title={label}
                  aria-label={label}
                  aria-pressed={active}
                  className={`yh-rail-btn${active ? ' is-active' : ''}`}
                  onClick={() => setGenre(value)}
                >
                  <Icon size={18} strokeWidth={1.9} aria-hidden="true" />
                </button>
              );
            })}
          </nav>

          <button
            type="button"
            onClick={handleToggleMute}
            title={muted ? '开启音效' : '静音'}
            aria-label={muted ? '开启音效' : '静音'}
            className={`yh-rail-btn${muted ? ' is-muted' : ' is-active'}`}
          >
            {muted ? (
              <VolumeX size={17} strokeWidth={2} aria-hidden="true" />
            ) : (
              <Volume2 size={17} strokeWidth={2} aria-hidden="true" />
            )}
          </button>
        </aside>

        {/* Center Workbench */}
        <section className="yh-center">
          {/* Topbar */}
          <header className="yh-topbar">
            <label className="yh-search-pill" htmlFor="yh-search-input">
              <Search size={15} strokeWidth={1.9} aria-hidden="true" />
              <input
                id="yh-search-input"
                type="text"
                className="yh-search-input"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="搜索游戏、引擎或标签…"
                aria-label="搜索游戏、引擎或标签"
              />
              {query && (
                <button
                  type="button"
                  className="yh-search-clear"
                  onClick={() => setQuery('')}
                  aria-label="清空搜索"
                >
                  <X size={13} strokeWidth={2.2} aria-hidden="true" />
                </button>
              )}
            </label>

            <div className="yh-top-meta">
              <div className="yh-progress-pill yh-tabular">
                <Trophy size={14} strokeWidth={2} aria-hidden="true" />
                <span>已通关 {totalCleared} / 5 关</span>
              </div>
              <button
                type="button"
                className="yh-icon-circle"
                onClick={openGuideDialog}
                title="键位与插件指南"
                aria-label="打开键位与插件指南"
              >
                <HelpCircle size={16} strokeWidth={1.9} aria-hidden="true" />
              </button>
              <div className="yh-brand-pill">
                <div className="yh-brand-av">PG</div>
                <div>
                  <div className="yh-brand-name">Plasticine Games</div>
                  <div className="yh-brand-code yh-mono">WEBGPU · RAPIER3D</div>
                </div>
              </div>
            </div>
          </header>

          {/* Forest Greeting Banner */}
          <div className="yh-banner">
            <svg
              className="yh-banner-sprigs"
              width="220"
              height="86"
              viewBox="0 0 220 86"
              fill="none"
              aria-hidden="true"
            >
              <path
                d="M40 86 Q38 42 46 22 M120 86 Q122 38 116 14 M176 86 Q174 48 182 32"
                className="yh-svg-sprout-stroke"
                strokeWidth="1.8"
                strokeOpacity="0.6"
              />
              <g className="yh-svg-sprout-fill" fillOpacity="0.78">
                <circle cx="46" cy="20" r="6" />
                <circle cx="38" cy="24" r="4" />
                <circle cx="54" cy="24" r="4" />
                <circle cx="116" cy="14" r="7" />
                <circle cx="107" cy="18" r="5" />
                <circle cx="125" cy="19" r="5" />
                <circle cx="182" cy="30" r="5" />
                <circle cx="176" cy="34" r="3.5" />
                <circle cx="189" cy="34" r="3.5" />
              </g>
            </svg>

            <div className="yh-banner-copy">
              <h1 className="yh-banner-title">选择一款游戏，即刻开滚</h1>
              <p className="yh-banner-sub">
                独立拆包懒加载与生命周期管理 · 退出自动回收 3D 引擎与音频
              </p>
            </div>

            <div className="yh-wheel-bar" role="group" aria-label="快捷切换座驾">
              {WHEEL_ORDER.map((id) => {
                const active = selectedWheelId === id;
                return (
                  <button
                    key={id}
                    type="button"
                    title={WHEEL_SPECS[id].name}
                    aria-label={`选择座驾：${WHEEL_SPECS[id].name}`}
                    aria-pressed={active}
                    className={`yh-wheel-btn${active ? ' is-active' : ''}`}
                    onClick={(e) => {
                      handleSelectWheel(id);
                      springPop(e.currentTarget);
                    }}
                  >
                    <WheelMiniIcon id={id} />
                  </button>
                );
              })}
            </div>
          </div>

          {/* Game Catalog */}
          <main className="yh-catalog">
            <div className="yh-section-head">
              <div className="yh-section-title-group">
                <h2 className="yh-section-title">游戏目录</h2>
                <span className="yh-section-sub yh-tabular">
                  {filteredGames.length} 款条目 · {genre}
                </span>
              </div>

              <div className="yh-section-tools">
                <div
                  className={`yh-view-switch${viewMode === 'list' ? ' is-list' : ''}`}
                  role="group"
                  aria-label="切换目录视图"
                >
                  <span className="yh-vs-thumb" aria-hidden="true" />
                  <button
                    type="button"
                    id="yh-view-grid"
                    aria-label="网格视图"
                    aria-pressed={viewMode === 'grid'}
                    className={`yh-vs-btn${viewMode === 'grid' ? ' is-active' : ''}`}
                    onClick={() => switchViewMode('grid')}
                  >
                    <LayoutGrid size={14} strokeWidth={2} aria-hidden="true" />
                  </button>
                  <button
                    type="button"
                    id="yh-view-list"
                    aria-label="列表视图"
                    aria-pressed={viewMode === 'list'}
                    className={`yh-vs-btn${viewMode === 'list' ? ' is-active' : ''}`}
                    onClick={() => switchViewMode('list')}
                  >
                    <List size={14} strokeWidth={2} aria-hidden="true" />
                  </button>
                </div>

                <Link to={playHref} className="yh-launch-cta">
                  <Play size={13} fill="currentColor" aria-hidden="true" />
                  <span>进入游玩</span>
                </Link>
              </div>
            </div>

            <div
              ref={catalogGridRef}
              className={`yh-catalog-grid${viewMode === 'list' ? ' is-list' : ''}`}
            >
              {filteredGames.map((game) => (
                <GameCard
                  key={game.id}
                  game={game}
                  playHref={game.id === 'rolly-wheel' ? playHref : undefined}
                />
              ))}

              {showDialCard && (
                <TelemetryDialCard
                  wheelId={selectedWheelId}
                  totalCleared={totalCleared}
                  totalFalls={rollyTotalFalls}
                  onCycleWheel={handleCycleWheel}
                />
              )}

              {filteredGames.length === 0 && (
                <div className="yh-empty">
                  <p className="yh-empty-title">没有找到匹配的游戏</p>
                  <p className="yh-empty-sub">试试清空关键词或切换左侧分类筛选</p>
                  <button
                    type="button"
                    className="yh-reset-btn"
                    onClick={() => {
                      setQuery('');
                      setGenre('全部');
                    }}
                  >
                    重置筛选
                  </button>
                </div>
              )}
            </div>
          </main>

          {/* Bottom 5-Level Kitchen Progress Strip */}
          <section className="yh-levels" aria-label="厨房五关进度">
            <div className="yh-levels-head">
              <h2 className="yh-levels-title">厨房五关进度</h2>
              <span className="yh-levels-progress yh-tabular">
                {totalCleared} / 5 已通关 · 坠落 {rollyTotalFalls} 次
              </span>
            </div>

            <div className="yh-levels-grid">
              {LEVELS.map((lvl, idx) => {
                const rec = rollyRecords[idx];
                const cleared = Boolean(rec?.completed);
                const selected = idx === selectedLevelIdx;
                return (
                  <button
                    key={lvl.id}
                    type="button"
                    aria-pressed={selected}
                    className={`yh-level-card${cleared ? ' is-cleared' : ''}${selected ? ' is-selected' : ''}`}
                    onClick={(e) => {
                      handleSelectLevel(idx);
                      springPop(e.currentTarget.querySelector('.yh-level-chk'));
                    }}
                  >
                    <span className="yh-level-chk" aria-hidden="true">
                      {cleared ? (
                        <Check size={13} strokeWidth={3} />
                      ) : (
                        String(idx + 1).padStart(2, '0')
                      )}
                    </span>
                    <div className="yh-level-text">
                      <div className="yh-level-name">{LEVEL_SHORT_NAMES[idx]}</div>
                      <div className="yh-level-meta yh-tabular">
                        {cleared
                          ? `最佳 ${formatDurationMs(rec?.bestTimeMs ?? null)}`
                          : lvl.difficultyLabel ?? '★★★☆☆'}
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          <footer className="yh-footer">
            <span>Plasticine Games · Three.js WebGPU + Rapier3D · 本地 GLB 热替换管线</span>
            <span>存档保存在浏览器 localStorage · 程序化 PBR 与 Web Audio 合成</span>
          </footer>
        </section>

        {/* Right Forest Quick-Launch Dock */}
        <LaunchDock
          selectedLevelIdx={selectedLevelIdx}
          selectedWheelId={selectedWheelId}
          isDefaultWheel={isDefaultWheel}
          rollyRecords={rollyRecords}
          onSelectLevel={handleSelectLevel}
          onSelectWheel={handleSelectWheel}
          onUseDefaultWheel={handleUseDefaultWheel}
          onLaunch={handleLaunch}
        />
      </div>

      {/* Native Controls & Plugin Guide Dialog */}
      <dialog
        ref={dialogRef}
        className="yh-dialog"
        aria-labelledby="yh-dialog-title"
        onClick={(e) => {
          if (e.target === dialogRef.current) {
            closeGuideDialog();
          }
        }}
      >
        <div className="yh-dialog-head">
          <h2 id="yh-dialog-title" className="yh-dialog-title">
            操作键位与插件接入指南
          </h2>
          <button
            type="button"
            className="yh-icon-circle"
            onClick={closeGuideDialog}
            aria-label="关闭指南弹窗"
          >
            <X size={16} strokeWidth={2} aria-hidden="true" />
          </button>
        </div>

        <table className="yh-dialog-table">
          <thead>
            <tr>
              <th>按键</th>
              <th>功能说明</th>
            </tr>
          </thead>
          <tbody>
            {KEYBINDS.map((item) => (
              <tr key={item.key}>
                <td>
                  <span className="yh-kbd">{item.key}</span>
                </td>
                <td>{item.desc}</td>
              </tr>
            ))}
          </tbody>
        </table>

        <div className="yh-dialog-note">
          扩展新游戏只需在 <code>src/games/</code> 下新建目录，并在{' '}
          <code>src/games/registry.ts</code> 中登记元数据与动态 <code>import()</code>{' '}
          入口，主导航页会自动呈现卡片并按需懒加载。
        </div>
      </dialog>
    </div>
  );
}
