---
schema: plasticine-design/v1
name: "Yarrow — Plasticine Games"
mode: operate
dials:
  variance: 4
  motion: 6
  density: 7
colors:
  bg: "oklch(0.851 0.021 131.5)"
  surface: "oklch(0.994 0.001 106.4)"
  surface-raised: "oklch(0.943 0.007 124.5)"
  surface-recessed: "oklch(0.954 0.009 128.6)"
  border: "oklch(0.878 0.015 130.0)"
  ink: "oklch(0.240 0.036 158.0)"
  ink-muted: "oklch(0.450 0.028 152.0)"
  accent: "oklch(0.316 0.045 160.5)"
  accent-ink: "oklch(0.971 0.015 119.1)"
  danger: "oklch(0.515 0.175 26.0)"
  success: "oklch(0.475 0.125 148.0)"
  sprout: "oklch(0.849 0.187 127.2)"
  sprout-ink: "oklch(0.215 0.038 158.0)"
  forest-raised: "oklch(0.365 0.047 158.2)"
  forest-muted: "oklch(0.840 0.020 145.0)"
  sprout-soft: "oklch(0.958 0.032 122.0)"
typography:
  display: "'Plus Jakarta Sans', 'PingFang SC', 'Noto Sans SC', sans-serif"
  body: "'Inter', 'PingFang SC', 'Noto Sans SC', sans-serif"
  mono: "'JetBrains Mono', ui-monospace, 'SFMono-Regular', monospace"
  base-size: "14px"
  line-height: 1.45
radius:
  sm: "10px"
  md: "16px"
  lg: "24px"
  full: "9999px"
motion:
  fast: "140ms"
  base: "240ms"
  exit: "140ms"
  ease: "cubic-bezier(0.22, 1, 0.36, 1)"
  spring: "cubic-bezier(0.34, 1.18, 0.64, 1)"
---

# Yarrow — Plasticine Games

> Deep botanical forest green framing crisp white arcade workbench cards, lit by fresh sprout-lime dials and a tactile slide-to-launch rail.

## Visual North Star

- **产品定位与受众**：面向桌面与移动浏览器的插件化创意小游戏游乐场（Plasticine Games）。以 Yarrow 标志性的森林墨绿左右锚柱包裹柔白主工作台，取代传统暗黑霓虹游戏大厅的喧闹感，让选关、挑座驾、查战绩与启动游戏的路径像精密植物标本台一样清爽可信。
- **材质隐喻与标志性母题**：药草标本纸与深绿亚麻封壳（Botanical Linen & Apothecary Paper）。标志性母题为「左右深绿锚柱（左 60px 窄图标轨 + 右 298px `快速出击` 决策板）」夹持柔白居中主区，以及一抹高识别度的嫩芽青柠（`sprout`）用于选中状态、速度仪表弧、已完成关卡勾选与底部滑动出击轨。
- **单一视觉锚点**：中区 2×2 目录右下角的 `座驾极速仪表` 半圆盘刻度表与右侧深绿 `快速出击` 面板底部的 `滑动进入厨房 ›››` 青柠滑轨，共同构成「选配预览 → 一键出击」的明确动线。
- **色彩与层次分工**：柔白与极浅鼠尾草白承担目录与关卡阅读表面；森林墨绿（`accent` / `forest-raised`）收拢筛选导航与出击决策流；嫩芽青柠（`sprout`）一律搭配深墨绿文字（`sprout-ink`），对比度 > 10:1；深绿面板次级文字统一采用 `forest-muted`。

## Colors

| Token | Value | Role |
|-------|-------|------|
| `bg` | `oklch(0.851 0.021 131.5)` | 外围柔灰鼠尾草衬底 |
| `surface` | `oklch(0.994 0.001 106.4)` | 主区游戏卡片、顶栏胶囊与关卡卡片洁白表面 |
| `surface-raised` | `oklch(0.943 0.007 124.5)` | 主画布柔雾浅绿底板 |
| `surface-recessed` | `oklch(0.954 0.009 128.6)` | 轻量分割、未上线标签与次级图标底 |
| `border` | `oklch(0.878 0.015 130.0)` | 1px 淡鼠尾草发丝描边 |
| `ink` | `oklch(0.240 0.036 158.0)` | 标题、仪表主数值与正文 |
| `ink-muted` | `oklch(0.450 0.028 152.0)` | 副标、引擎说明与未完成关卡备注 |
| `accent` | `oklch(0.316 0.045 160.5)` | 森林墨绿主结构（左轨、问候横幅与快速出击板） |
| `accent-ink` | `oklch(0.971 0.015 119.1)` | 森林绿表面上的柔白高对比文字 |
| `danger` | `oklch(0.515 0.175 26.0)` | 异常或静音警示 |
| `success` | `oklch(0.475 0.125 148.0)` | 已通关状态与完成指示 |
| `sprout` | `oklch(0.849 0.187 127.2)` | 嫩芽青柠主高光（滑轨、选中态、仪表弧） |
| `sprout-ink` | `oklch(0.215 0.038 158.0)` | 青柠色实心按钮与胶囊上的深墨绿文字（10.4:1） |
| `forest-raised` | `oklch(0.365 0.047 158.2)` | 深绿面板内的按钮、标签与指标槽 |
| `forest-muted` | `oklch(0.840 0.020 145.0)` | 深绿面板内的次级说明与单位文字（> 6:1） |
| `sprout-soft` | `oklch(0.958 0.032 122.0)` | 已通关关卡卡与可游玩胶囊浅底 |

## Typography

- **Display**：`'Plus Jakarta Sans', 'PingFang SC', 'Noto Sans SC', sans-serif` —— 用于主标题、仪表速度数值、通行证大号关卡数字与面板标题（字重 600–800，字距 `-0.03em`）。
- **Body**：`'Inter', 'PingFang SC', 'Noto Sans SC', sans-serif` —— 用于导航提示、关卡文案、搜索与按钮文字（基础字号 `14px`，行高 `1.45`）。
- **Mono / Numerals**：`'JetBrains Mono', ui-monospace, 'SFMono-Regular', monospace` —— 配合 `font-variant-numeric: tabular-nums` 渲染通关计时、速度读数、关卡编号与按键提示。

## Spacing & Layout

- 遵循 **4px 基础栅格**，外层工作台圆角 `24px`，左图标轨宽 `60px`，右出击板宽 `298px`，主区区块间距 `12px`。
- **桌面工作台骨架（`1440×900`）**：
  - **左森林绿图标轨**：顶部青柠花簇品牌标，中部 3 枚功能图标（游戏大厅 / 快速开玩 / 键位与接入指南），底部音效开关按钮。
  - **居中柔白主区**：
    - 顶栏：胶囊搜索框 + 通关进度胶囊 + 键位指南圆按钮 + 品牌档案胶囊。
    - 深绿问候横幅：主标题 + 副标 + 手绘矢量蓍草剪影 + 5 枚圆形座驾快捷切换钮。
    - 游戏目录区：右上角滑动拇指网格↔列表双视图开关与青柠色 `进入游玩` 主按钮；默认双列对称卡片（真实已上线的 `Rolly：厨房奥德赛奶酪轮` 精选卡 + `座驾极速仪表` 半圆盘卡），不放置虚假占位游戏。
    - 厨房五关进度条：5 张横向关卡卡，同步右侧出击面板选中关与本地通关记录。
  - **右森林绿快速出击板**：关卡轮换头（`<` / `>`）+ 3 枚数据胶囊 + `01–05` 选关圆钮 + 3×2 座驾选择 + 摘要行 + 底部 `滑动进入厨房 ›››` 滑动确认轨（完成后展开撕边白纸出击凭证卡）。
- **局内 HUD 与共用播放器外壳（`GamePlayerPage` / `RollyGame`）**：
  - 顶栏两侧返回/静音/暂停胶囊采用森林墨绿半透明表面（`accent / 0.92`），中间遥测胶囊采用洁白 `surface` 表面配 5 关森林绿切换轨与青柠进度条；移动端 `≤ 900px` 时中间遥测区自动下移至 `top: 56px` 防止碰撞。
  - 底部倾角条与操作提示条统一为深森林绿胶囊，按键激活时高亮为 `sprout / sprout-ink`；`Tab` / `V` 展开的右侧物理调参台采用「森林绿顶头 + 洁白滑块体」，已移除物理预设档位，默认直接为「丝滑爽玩」参数（`1.15 / 1.05 / 1.12 / 0.45 / 0.92 / 1.18 / 1.35 / 1.25`）。
  - 入场卡、暂停弹窗、玩法秘籍与通关通行证均采用洁白 `surface` 圆角卡片与虚线撕边视觉语言。
- **平板与移动端断点**：
  - `≤ 1120px`：快速出击板下移至底部全宽，关卡进度条改为多列折行。
  - `≤ 767px`：左轨转为顶部横向森林绿工具栏（热区 ≥ `44×44px`），所有容器单列或双列自适应，严守零水平溢出（`scrollWidth <= innerWidth`）。

## Components

1. **目录网格 ↔ 列表双视图（FLIP）**：右上角滑动指示器在 2×2 网格与单列横向条带间切换，卡片通过 WAAPI `getBoundingClientRect()` 执行真正 FLIP 位移/缩放过渡。
2. **座驾极速仪表（半圆盘刻度表）**：SVG 弧线 + 旋转刻度针呈现所选座驾最高速度，切换座驾时通过 `rAF` 同步滚变数字、指针角度与青柠进度弧描边（`420ms`）。
3. **五关进度条**：点击任意关卡同步右侧出击面板；已通关关卡呈现浅青柠底与青柠圆勾标。
4. **快速出击板与 `滑动进入厨房` 滑轨**：支持指针/鼠标拖拽（含 `pointercancel` 与窗口 `blur` 中断恢复）及键盘 `Enter` / `Space` 触发；超过 75% 阈值吸合并展开带虚线撕边、SVG 对勾描边动画与极简条码的出击凭证卡，支持携带 `?level=&wheel=` 参数直达对应关卡与座驾。
5. **键位与插件指南弹窗**：使用原生 `<dialog>` 实现，支持 `Esc` 关闭并归还焦点。

## Motion Thesis

- **主视觉形变**：目录卡片在 2×2 网格与单列列表间执行真实 WAAPI FLIP 形变（`480ms cubic-bezier(0.22, 1, 0.36, 1)`），替代生硬重排。
- **弹性切换与滑入**：切换关卡时资料卡执行轻盈 `translateX` + `opacity` 滑切替换；座驾圆钮、选关圆钮、视图切换拇指使用 `spring`（`cubic-bezier(0.34, 1.18, 0.64, 1)`）克制微弹落位。
- **连续数值与仪表扫动**：`座驾极速仪表` 的速度数值、表针旋转与青柠进度弧通过 `rAF` 同频扫动（`420ms`）。
- **物理确认与凭证绘制**：`滑动进入厨房` 手柄实时跟随拖拽与填充推进，未达 75% 阈值弹簧回弹，达标后展开白纸出击凭证并绘制 SVG 对勾描边动画（`stroke-dashoffset`）。

## Named Rules (Do's & Don'ts)

- **青柠深墨法则**：`sprout` 嫩芽青柠背景上永远搭配 `sprout-ink` 深森林墨绿文字与图标，禁止白字放青柠底。
- **零裸色值法则**：业务组件（`src/hub/*`）与内联 SVG 严禁裸写 `#hex` 色值，全部消费 `--pd-*` 语义变量或 token CSS 类。
- **单层容器法则**：白卡内部不再嵌套带圆角/边框的二级卡片，依靠明度差与留白区分层级。
- **零塑料装饰法则**：禁用 Emoji 充当 UI 图标、禁用裸原生表单外观与默认矩形聚焦框、禁用 `ease-in` 与 `transition: all`；所有动画均尊重 `prefers-reduced-motion: reduce`。
- **隔离边界法则**：统一重做导航大厅、播放器外壳与 `RollyGame` 全部 2D UI 界面，保留 `RollyGame` 内原有 3D WebGPU/Rapier3D 渲染管线与悬浮奶酪蓄力环。
