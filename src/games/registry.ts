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
];

export function getGameById(id: string | undefined): GameManifest | undefined {
  if (!id) return undefined;
  return GAME_REGISTRY.find((g) => g.id === id);
}
