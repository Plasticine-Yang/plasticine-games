import type { GameManifest } from '../shared/types';

export const GAME_REGISTRY: GameManifest[] = [
  {
    id: 'rolly-wheel',
    title: 'Rolly：厨房奥德赛奶酪轮',
    englishTitle: 'Rolly: WebGPU Kitchen Odyssey',
    tagline: '闯荡 5 大高难 WebGPU 室内厨房奇观：瓷盆漩涡、浓咖回廊、烘焙飞墙、酒窖飘移与主厨盛宴铜锅塔！',
    description:
      '基于 Three.js WebGPU + TSL + Rapier3D 打造的 5 关硬核室内厨房平衡跑酷：从瓷盆漩涡大厅出发，历经浓咖旋涡与公转锅铲、烘焙坊熔融焦糖与瓷砖防溅背墙贴墙飞跃、哥特红酒窖极速飘移，最终登顶主厨盛宴香槟铜锅塔。含公转/滑动机关板、炽热炉灶陷阱、Q/E 双脚蹬轮狂奔、1–5 实时切座驾、真实倾倒救车与外部 GLB 热替换。',
    genre: '3D 物理跑酷',
    engineTag: 'Three.js WebGPU + Rapier3D',
    difficulty: '硬核魔性',
    badge: '5 关 WebGPU 厨房奥德赛',
    accentFrom: '#ef4444',
    accentTo: '#f59e0b',
    controls: [
      { key: 'Q / E', label: '左右脚蹬轮 / 双按狂奔' },
      { key: 'Space', label: '蓄力跳' },
      { key: '1-5', label: '切座驾' },
      { key: 'Tab', label: '调参台 / GLB' },
      { key: 'B', label: '返回大厅' },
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
