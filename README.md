# Plasticine Games

插件化多游戏网页游乐场（Vite 6 + React 19 + TypeScript + Tailwind CSS v4）。各游戏独立拆包懒加载，退出自动销毁引擎与音频资源。

## 首发游戏：Rolly：老鼠骑奶酪轮

致敬 xQc 直播 Vibe Coding 爆红的 3D 老鼠骑奶酪轮平衡跑酷游戏，采用纯程序化几何、PBR 法线/粗糙度贴图与拟真 Foley 音效实现，零外部资源等待。

- **技术栈**：Three.js + `@dimforge/rapier3d-compat`（混合物理：刚体碰撞 + 真实倾角/陀螺稳定/原地侧倒扶正）
- **光影管线**：自定义 Golden-Hour Sky-IBL（`PMREMGenerator`）、线性距离雾、`EffectComposer` + `GTAOPass` + `UnrealBloomPass` + `OutputPass`（ACES Filmic）
- **内容**：5 关云海浮岛赛道、5 种可实时热切换的 PBR 座驾圆轮（经典 `ROLLY` 奶酪轮、糖霜甜甜圈、丹麦饼干盒盖、汽水瓶盖、巨型红蜡奶酪轮）、漂浮奶酪块收集与 **Vibe 实时物理调参台**
- **音效**：纯 Web Audio API 立体声卷积混响 + 粉/布朗噪声木轮滚动、木板接缝节拍轻响、风声蓄力与马林巴五声音阶拾取音效

### 操作键位

| 按键 | 功能 |
| --- | --- |
| `W` / `S` / `↑` / `↓` | 前后蹬轮驱动 |
| `A` / `D` / `←` / `→` | 转向压弯 / 反打救车 |
| `Space` | 按住蓄力，松开跳跃 / 贴墙弹射跳 |
| `R` | 回到当前检查点 |
| `C` | 切换视角（标准 / 特写 / 广角） |
| `V` | 开关 Vibe 实时物理调参台与座驾切换 |
| `ESC` | 暂停 / 返回主导航页 |

## 快速开始

```bash
pnpm install
pnpm dev      # 本地开发
pnpm build    # 类型检查 + 生产构建
```

## 扩展新游戏

在 `src/games/` 下新增游戏目录，并在 `src/games/registry.ts` 中注册元数据与动态 `import()` 入口，主导航大厅会自动呈现新卡片并按需懒加载。
