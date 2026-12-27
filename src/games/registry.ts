import type { GameManifest } from '../shared/types';

export const GAME_REGISTRY: GameManifest[] = [
  {
    id: 'rolly-wheel',
    title: 'Rolly：老鼠骑奶酪轮',
    englishTitle: 'Rolly Cheese Wheel Odyssey',
    tagline: '踩着焦糖边 ROLLY 奶酪轮与红围巾小白鼠，飞跃阳光云海橡木浮岛！',
    description:
      '对标 xQc 直播视频打造的暖阳光云海 PBR 风格 3D 老鼠物理平衡跑酷。含 5 关云端赛道、可实时切换的 5 种圆轮座驾、真实倾倒救车物理、贴墙滑行与 Vibe 调参台。',
    genre: '3D 物理跑酷',
    engineTag: 'Three.js + Rapier3D',
    difficulty: '硬核魔性',
    badge: 'xQc 直播名场面复刻',
    accentFrom: '#ef4444',
    accentTo: '#f59e0b',
    controls: [
      { key: 'WASD', label: '蹬轮 / 压弯' },
      { key: 'Space', label: '蓄力跳' },
      { key: 'V', label: 'Vibe 调参台' },
      { key: 'R', label: '回检查点' },
    ],
    available: true,
    load: () => import('./rolly-wheel/RollyGame'),
  },
  {
    id: 'kitchen-pinball',
    title: '厨房弹珠大乱斗',
    englishTitle: 'Kitchen Chaos Pinball',
    tagline: '在平底锅、奶酪块与烤面包机之间弹射夺分（插件扩展槽位）。',
    description:
      '预留的 2D Canvas 物理弹珠游戏槽位，按 registry.ts 规范接入即可在主导航页自动上线。',
    genre: '即将上线',
    engineTag: '2D Canvas 插件槽',
    difficulty: '休闲爽玩',
    badge: '敬请期待',
    accentFrom: '#3b82f6',
    accentTo: '#06b6d4',
    controls: [
      { key: 'A / D', label: '挡板击球' },
      { key: 'Space', label: '弹簧发射' },
    ],
    available: false,
  },
  {
    id: 'sewer-drift',
    title: '下水道漂移竞速',
    englishTitle: 'Sewer Drift Arcade',
    tagline: '驾驭易拉罐赛车在荧光水道弯道狂飙漂移（插件扩展槽位）。',
    description:
      '预留的俯视角街机竞速游戏槽位，演示 Plasticine Games 平台多类型异构游戏扩展能力。',
    genre: '即将上线',
    engineTag: 'WebGL / Pixi 插件槽',
    difficulty: '街机竞速',
    badge: '敬请期待',
    accentFrom: '#10b981',
    accentTo: '#84cc16',
    controls: [
      { key: 'WASD', label: '油门 / 转向' },
      { key: 'Shift', label: '氮气漂移' },
    ],
    available: false,
  },
];

export function getGameById(id: string | undefined): GameManifest | undefined {
  if (!id) return undefined;
  return GAME_REGISTRY.find((g) => g.id === id);
}
