import type { LevelDef, WheelId, WheelSpec } from './types';

export const WHEEL_SPECS: Record<WheelId, WheelSpec> = {
  rolly_cheese: {
    id: 'rolly_cheese',
    name: '经典 ROLLY 奶酪轮',
    englishName: 'Classic ROLLY Cheese',
    radius: 0.78,
    thickness: 0.48,
    driveTorque: 27,
    maxSpeed: 15.6,
    turnRate: 2.15,
    lateralGrip: 9.2,
    balanceSensitivity: 0.9,
    jumpMultiplier: 1.08,
    restitution: 0.14,
    wallGrip: 1.15,
    description: '焦糖蜡边印着 ROLLY 与鼠头徽章，陀螺回正清晰，视频原版同款！',
    accentColor: '#d97706',
    crumbColor: '#f5b93a',
  },
  donut: {
    id: 'donut',
    name: '糖霜甜甜圈',
    englishName: 'Frosted Donut',
    radius: 0.8,
    thickness: 0.48,
    driveTorque: 28.5,
    maxSpeed: 16.4,
    turnRate: 2.1,
    lateralGrip: 8.8,
    balanceSensitivity: 0.92,
    jumpMultiplier: 1.12,
    restitution: 0.28,
    wallGrip: 1.32,
    description: '粉釉糖霜微弹软绵，彩糖针旋转感十足，贴墙滑行吸附力极强！',
    accentColor: '#ec4899',
    crumbColor: '#f9a8d4',
  },
  cookie_tin: {
    id: 'cookie_tin',
    name: '丹麦饼干盒盖',
    englishName: 'Cookie Tin Lid',
    radius: 0.84,
    thickness: 0.42,
    driveTorque: 32,
    maxSpeed: 18.6,
    turnRate: 2.25,
    lateralGrip: 5.4,
    balanceSensitivity: 1.05,
    jumpMultiplier: 1.08,
    restitution: 0.12,
    wallGrip: 1.12,
    description: '拉丝蓝铁皮盒盖极速飞驰，低摩擦漂移过弯手感超刺激。',
    accentColor: '#2563eb',
    crumbColor: '#93c5fd',
  },
  bottle_cap: {
    id: 'bottle_cap',
    name: '汽水瓶盖',
    englishName: 'Bottle Cap',
    radius: 0.66,
    thickness: 0.36,
    driveTorque: 26,
    maxSpeed: 14.8,
    turnRate: 2.45,
    lateralGrip: 9.8,
    balanceSensitivity: 0.78,
    jumpMultiplier: 1.04,
    restitution: 0.12,
    wallGrip: 1.05,
    description: '锯齿卷边轻盈灵活，窄板微调转向快人一步。',
    accentColor: '#dc2626',
    crumbColor: '#fca5a5',
  },
  red_wax_cheese: {
    id: 'red_wax_cheese',
    name: '巨型红蜡奶酪轮',
    englishName: 'Red-Wax Cheese Wheel',
    radius: 0.96,
    thickness: 0.56,
    driveTorque: 30,
    maxSpeed: 17.4,
    turnRate: 1.92,
    lateralGrip: 8.6,
    balanceSensitivity: 1.08,
    jumpMultiplier: 1.14,
    restitution: 0.16,
    wallGrip: 1.2,
    description: '大半径高惯量终极座驾！稳住倾角，冲向云顶拱门！',
    accentColor: '#b91c1c',
    crumbColor: '#facc15',
  },
};

export const WHEEL_ORDER: WheelId[] = [
  'rolly_cheese',
  'donut',
  'cookie_tin',
  'bottle_cap',
  'red_wax_cheese',
];

export const LEVELS: LevelDef[] = [
  // =========================================================================
  // LEVEL 1: SKY PLANK GENESIS — EXACT xqc.mp4 HOMAGE (CLASSIC ROLLY CHEESE)
  // =========================================================================
  {
    index: 0,
    id: 'sky-plank-genesis',
    title: '第 1 关：云端木板初体验',
    subtitle: '座驾：经典 ROLLY 奶酪轮 · 阳光云海与橡木浮岛',
    loreQuote: '“踩上焦糖边 ROLLY 奶酪轮，迎着午后阳光在云海木板间全速飞跃！”',
    wheelId: 'rolly_cheese',
    skyTopColor: '#669ad8',
    skyHorizonColor: '#ede8e1',
    cloudColor: '#faf7f2',
    fogColor: '#e4e5e7',
    fogNear: 68,
    fogFar: 235,
    sunColor: '#ffeccf',
    sunIntensity: 2.6,
    cloudY: -7.5,
    killY: -9.5,
    spawnPos: [0, 1.35, 2],
    spawnYaw: 0,
    goalPos: [6, 1.7, -80],
    checkpoints: [
      { pos: [1.5, 1.65, -37], spawnYaw: 0 },
      { pos: [6, 1.75, -59], spawnYaw: 0 },
    ],
    platforms: [
      // Wide honey-oak starting deck (classic xqc.mp4 wide deck view)
      { pos: [0, -0.45, -3], size: [9.2, 0.9, 17], kind: 'wood' },
      // Gap 1: 4.5u -> Staggered deck slightly left & slightly raised
      { pos: [-2.0, -0.1, -21], size: [7.4, 0.9, 10], kind: 'wood' },
      // Stepped-right overlapping platform (zero dead gap feel)
      { pos: [1.8, 0.15, -30], size: [7.4, 0.9, 9.5], kind: 'wood' },
      // Checkpoint 1 platform
      { pos: [1.5, 0.35, -38.5], size: [7.2, 0.9, 9], kind: 'wood' },
      // Gap 2: 4.8u jump to wide angled approach deck
      { pos: [6.0, 0.45, -53], size: [11.5, 0.9, 12], kind: 'wood' },
      // Final straight finish plaza decorated with crates, cones & candy-striped gantry!
      { pos: [6.0, 0.45, -72], size: [12.0, 0.9, 26], kind: 'wood' },
    ],
    props: [
      // Corner torches framing start & staggered decks just like xqc.mp4!
      { kind: 'torch', pos: [-4.1, 0.0, 4.6] },
      { kind: 'torch', pos: [4.1, 0.0, 4.6] },
      { kind: 'torch', pos: [-5.1, 0.35, -25.2] },
      { kind: 'torch', pos: [4.8, 0.8, -42.2] },
      { kind: 'torch', pos: [11.2, 0.9, -47.6] },
      // Mouse-stamped wooden crates on the finish plaza (right side of xqc.mp4!)
      { kind: 'crate', pos: [10.4, 0.9, -71], stampColor: 'blue', scale: 1.05 },
      { kind: 'crate', pos: [10.4, 1.95, -71], stampColor: 'red', scale: 0.95, rotY: 0.18 },
      { kind: 'crate', pos: [9.0, 0.9, -71.2], stampColor: 'red', scale: 0.9, rotY: -0.22 },
      // Cute red-and-white mini cones lining the runway
      { kind: 'cone', pos: [2.2, 0.9, -63] },
      { kind: 'cone', pos: [9.8, 0.9, -63] },
      { kind: 'cone', pos: [2.4, 0.9, -69] },
      { kind: 'cone', pos: [9.6, 0.9, -69] },
      { kind: 'cone', pos: [3.2, 0.9, -76] },
      { kind: 'cone', pos: [8.8, 0.9, -76] },
      // Low practice jump bar
      { kind: 'hurdle', pos: [6.0, 0.9, -66] },
    ],
    collectibles: [
      [-1.0, 2.0, -13.8],
      [-2.0, 1.5, -21.0],
      [0.4, 1.8, -26.8],
      [3.8, 2.3, -45.2],
      [6.0, 2.0, -56.5],
      [6.0, 2.1, -66.0],
    ],
  },

  // =========================================================================
  // LEVEL 2: SUNNY CLOUD HOPPING — CLASSIC ROLLY CHEESE
  // =========================================================================
  {
    index: 1,
    id: 'sunny-cloud-hops',
    title: '第 2 关：云海跳跃栈道',
    subtitle: '座驾：经典 ROLLY 奶酪轮 · 蓄力飞跃与加速跳台',
    loreQuote: '“高空微风渐起！稳住倾角，借着木板加速条跃过云海鸿沟。”',
    wheelId: 'rolly_cheese',
    skyTopColor: '#5c93d4',
    skyHorizonColor: '#e9eef4',
    cloudColor: '#f8fafc',
    fogColor: '#dee6ef',
    fogNear: 60,
    fogFar: 220,
    sunColor: '#ffecd0',
    sunIntensity: 3.15,
    cloudY: -8.0,
    killY: -10.0,
    spawnPos: [0, 1.35, 2],
    spawnYaw: 0,
    goalPos: [0, 4.6, -104],
    checkpoints: [
      { pos: [0, 2.15, -40], spawnYaw: 0 },
      { pos: [0, 3.65, -76], spawnYaw: 0 },
    ],
    platforms: [
      { pos: [0, -0.45, -3], size: [8.4, 0.9, 14], kind: 'wood' },
      // Island hop 1
      { pos: [-2.2, 0.0, -18], size: [6.0, 0.9, 7.0], kind: 'wood' },
      // Island hop 2
      { pos: [2.2, 0.45, -28.5], size: [6.0, 0.9, 7.0], kind: 'wood' },
      // Checkpoint 1 deck
      { pos: [0, 0.9, -40], size: [8.6, 0.9, 9.0], kind: 'wood' },
      // Boost strip leading to angled launch ramp
      { pos: [0, 0.95, -50], size: [5.4, 0.9, 11.0], kind: 'boost' },
      { pos: [0, 1.65, -57.2], size: [5.4, 0.85, 4.8], rot: [0.22, 0, 0], kind: 'ramp' },
      // Landing deck after exciting 8.5u cloud chasm
      { pos: [0, 2.2, -73.5], size: [8.8, 0.9, 12.0], kind: 'wood' },
      // Ascending S-curve timber steps
      { pos: [-3.4, 2.8, -84.5], size: [5.2, 0.9, 9.0], rot: [0.08, 0.22, 0], kind: 'wood' },
      { pos: [1.2, 3.25, -94], size: [5.4, 0.9, 8.5], rot: [0.08, -0.2, 0], kind: 'wood' },
      // Finish plaza
      { pos: [0, 3.35, -104], size: [11.0, 0.9, 14.0], kind: 'wood' },
    ],
    props: [
      { kind: 'torch', pos: [-3.7, 0.0, 3.4] },
      { kind: 'torch', pos: [3.7, 0.0, 3.4] },
      { kind: 'torch', pos: [-4.6, 0.45, -21] },
      { kind: 'torch', pos: [4.6, 0.9, -31.5] },
      { kind: 'torch', pos: [-3.8, 1.35, -44] },
      { kind: 'torch', pos: [3.8, 1.35, -44] },
      { kind: 'hurdle', pos: [0, 2.65, -71] },
      { kind: 'crate', pos: [-3.8, 3.8, -101], stampColor: 'red', scale: 1.0 },
      { kind: 'crate', pos: [3.8, 3.8, -101], stampColor: 'blue', scale: 1.0 },
      { kind: 'cone', pos: [-2.6, 3.8, -98] },
      { kind: 'cone', pos: [2.6, 3.8, -98] },
    ],
    collectibles: [
      [-1.2, 2.2, -12.6],
      [0.2, 2.5, -23.5],
      [0.0, 4.1, -61.0],
      [0.0, 4.8, -64.2],
      [0.0, 4.0, -67.2],
      [-2.8, 4.2, -84.0],
      [0.8, 4.7, -94.0],
    ],
  },

  // =========================================================================
  // LEVEL 3: SUNSET WALL-RIDE — FROSTED DONUT
  // =========================================================================
  {
    index: 2,
    id: 'sunset-wallride',
    title: '第 3 关：落日弧墙飞跃',
    subtitle: '座驾：糖霜甜甜圈 · 夕阳云海与高速贴墙滑行',
    loreQuote: '“甜甜圈糖霜自带神级吸附，斜切黄黑木板广告牌就能飞檐走壁！”',
    wheelId: 'donut',
    skyTopColor: '#5a72b8',
    skyHorizonColor: '#f5c7a2',
    cloudColor: '#fae4d3',
    fogColor: '#e8c8b0',
    fogNear: 58,
    fogFar: 220,
    sunColor: '#ffd59c',
    sunIntensity: 3.3,
    cloudY: -8.5,
    killY: -10.5,
    spawnPos: [0, 1.35, 2],
    spawnYaw: 0,
    goalPos: [0, 4.8, -112],
    checkpoints: [
      { pos: [0, 2.35, -44], spawnYaw: 0 },
      { pos: [0, 3.25, -84], spawnYaw: 0 },
    ],
    platforms: [
      { pos: [0, -0.45, -5], size: [8.8, 0.9, 18], kind: 'wood' },
      { pos: [0, -0.4, -17.5], size: [5.8, 0.9, 7.0], kind: 'boost' },
      // First Wall-Ride billboard (right side, safety bridge below for smooth learning)
      { pos: [0, -0.45, -30], size: [3.4, 0.9, 19], kind: 'wood' },
      { pos: [3.4, 1.9, -30], size: [0.9, 5.2, 18], kind: 'wall_ride', wallNormalSign: -1 },
      // Checkpoint 1 deck
      { pos: [0, 1.1, -45.5], size: [9.0, 0.9, 13], kind: 'wood' },
      // Mid timber beam
      { pos: [0, 1.3, -58.5], size: [4.2, 0.9, 12], kind: 'wood' },
      // Second Wall-Ride billboard (left side)
      { pos: [-3.5, 3.2, -71.5], size: [0.9, 5.4, 15], kind: 'wall_ride', wallNormalSign: 1 },
      { pos: [-0.2, 0.9, -71.5], size: [3.4, 0.9, 14], kind: 'wood' },
      // Checkpoint 2 deck
      { pos: [0, 2.0, -85], size: [9.0, 0.9, 13], kind: 'wood' },
      // Final boost ramp over sunset clouds
      { pos: [0, 2.65, -96], size: [6.0, 0.9, 9.5], rot: [0.18, 0, 0], kind: 'boost' },
      { pos: [0, 3.55, -112], size: [11.5, 0.9, 14], kind: 'wood' },
    ],
    props: [
      { kind: 'torch', pos: [-3.8, 0.0, 3.5] },
      { kind: 'torch', pos: [3.8, 0.0, 3.5] },
      { kind: 'torch', pos: [-3.8, 1.55, -49] },
      { kind: 'torch', pos: [3.8, 1.55, -49] },
      { kind: 'cone', pos: [1.6, 0.0, -21] },
      { kind: 'cone', pos: [-1.6, 1.55, -53] },
      { kind: 'crate', pos: [4.2, 4.0, -109], stampColor: 'red', scale: 1.05 },
      { kind: 'crate', pos: [-4.2, 4.0, -109], stampColor: 'blue', scale: 1.05 },
    ],
    collectibles: [
      [2.2, 2.4, -24],
      [2.2, 2.8, -30],
      [2.2, 2.6, -36],
      [-2.3, 3.4, -67],
      [-2.3, 3.8, -73],
      [0, 5.0, -103],
    ],
  },

  // =========================================================================
  // LEVEL 4: HIGH-ALTITUDE DRIFT — COOKIE TIN
  // =========================================================================
  {
    index: 3,
    id: 'alpine-drift-course',
    title: '第 4 关：高空漂移回廊',
    subtitle: '座驾：丹麦饼干盒盖 · 下坡极速与丝滑漂移弯道',
    loreQuote: '“蓝铁皮盒盖像黄油一样顺滑！弯道反打稳住重心，切莫滑出云端。”',
    wheelId: 'cookie_tin',
    skyTopColor: '#588cd0',
    skyHorizonColor: '#e4ebf3',
    cloudColor: '#f6f9fc',
    fogColor: '#dae3ee',
    fogNear: 62,
    fogFar: 225,
    sunColor: '#ffe8c6',
    sunIntensity: 3.2,
    cloudY: -9.5,
    killY: -11.5,
    spawnPos: [0, 2.85, 2],
    spawnYaw: 0,
    goalPos: [6, 3.8, -126],
    checkpoints: [
      { pos: [7, 1.85, -52], spawnYaw: 0 },
      { pos: [6, 2.7, -96], spawnYaw: 0 },
    ],
    platforms: [
      { pos: [0, 1.0, -4], size: [8.8, 0.9, 14], kind: 'wood' },
      // Exhilarating downhill speed chute
      { pos: [0, -0.35, -18.5], size: [7.6, 0.9, 16], rot: [-0.18, 0, 0], kind: 'wood' },
      // Wide sweeping drift deck
      { pos: [3.4, -0.8, -34], size: [9.4, 0.9, 18], rot: [0, -0.3, 0], kind: 'wood' },
      // Checkpoint 1 terrace
      { pos: [7, 0.55, -51], size: [9.4, 0.9, 13], kind: 'wood' },
      // Slalom deck with red hazard bumpers
      { pos: [7, 0.65, -67], size: [9.6, 0.9, 19], kind: 'wood' },
      { pos: [4.8, 1.4, -63], size: [2.2, 0.6, 2.2], kind: 'hazard' },
      { pos: [9.2, 1.4, -71], size: [2.2, 0.6, 2.2], kind: 'hazard' },
      // Dual wall-ride corridor
      { pos: [7, 0.75, -83], size: [5.0, 0.9, 15], kind: 'wood' },
      { pos: [3.7, 3.2, -83], size: [0.9, 5.2, 14], kind: 'wall_ride', wallNormalSign: 1 },
      { pos: [10.3, 3.2, -83], size: [0.9, 5.2, 14], kind: 'wall_ride', wallNormalSign: -1 },
      // Checkpoint 2 deck
      { pos: [6, 1.45, -97], size: [9.0, 0.9, 13], kind: 'wood' },
      // Boost launch ramp over cloud canyon
      { pos: [6, 1.55, -106.5], size: [5.8, 0.9, 8.5], kind: 'boost' },
      { pos: [6, 2.1, -112], size: [5.8, 0.85, 4.4], rot: [0.22, 0, 0], kind: 'ramp' },
      { pos: [6, 2.55, -126], size: [11.5, 0.9, 14], kind: 'wood' },
    ],
    props: [
      { kind: 'torch', pos: [-3.9, 1.45, 2.5] },
      { kind: 'torch', pos: [3.9, 1.45, 2.5] },
      { kind: 'cone', pos: [3.2, 1.0, -49] },
      { kind: 'cone', pos: [10.6, 1.0, -49] },
      { kind: 'crate', pos: [10.2, 1.0, -55], stampColor: 'blue', scale: 1.0 },
      { kind: 'hurdle', pos: [7.0, 1.2, -79] },
      { kind: 'torch', pos: [1.5, 3.0, -122] },
      { kind: 'torch', pos: [10.5, 3.0, -122] },
    ],
    collectibles: [
      [0, 1.3, -15],
      [2.8, 0.8, -32],
      [7, 2.4, -67],
      [4.9, 3.0, -83],
      [9.1, 3.0, -83],
      [6, 4.4, -118],
    ],
  },

  // =========================================================================
  // LEVEL 5: GOLDEN SKY CITADEL — GIANT RED-WAX CHEESE WHEEL
  // =========================================================================
  {
    index: 4,
    id: 'golden-sky-citadel',
    title: '第 5 关：主厨云顶圣殿',
    subtitle: '座驾：巨型红蜡奶酪轮 · 终极综合赛道，加冕云顶鼠王',
    loreQuote: '“戴上白色厨师帽，蹬起巨型红蜡奶酪轮，冲向金色夕阳终点拱门！”',
    wheelId: 'red_wax_cheese',
    skyTopColor: '#4e66b0',
    skyHorizonColor: '#f7cfa0',
    cloudColor: '#fcecd2',
    fogColor: '#e9c8a2',
    fogNear: 64,
    fogFar: 235,
    sunColor: '#ffd294',
    sunIntensity: 3.4,
    cloudY: -10.0,
    killY: -12.0,
    spawnPos: [0, 1.85, 2],
    spawnYaw: 0,
    goalPos: [0, 9.2, -142],
    checkpoints: [
      { pos: [0, 2.5, -48], spawnYaw: 0 },
      { pos: [0, 5.2, -98], spawnYaw: 0 },
    ],
    platforms: [
      { pos: [0, -0.45, -5], size: [9.6, 0.9, 18], kind: 'wood' },
      // Narrow oak balance beam
      { pos: [0, -0.15, -23], size: [4.6, 0.9, 16], kind: 'wood' },
      // Stepping island with hurdle
      { pos: [0, 0.65, -36], size: [7.8, 0.9, 8.5], kind: 'wood' },
      // Checkpoint 1 plaza
      { pos: [0, 1.25, -48], size: [9.4, 0.9, 12], kind: 'wood' },
      // Boost into dual cutting-board wall-ride gauntlet
      { pos: [0, 1.35, -58.5], size: [5.8, 0.9, 9.5], kind: 'boost' },
      { pos: [3.8, 3.8, -70], size: [0.95, 5.6, 14], kind: 'wall_ride', wallNormalSign: -1 },
      { pos: [0.4, 1.35, -70], size: [3.6, 0.9, 14], kind: 'wood' },
      { pos: [-3.8, 4.6, -84], size: [0.95, 5.6, 14], kind: 'wall_ride', wallNormalSign: 1 },
      { pos: [-0.4, 2.2, -84], size: [3.6, 0.9, 14], kind: 'wood' },
      // Checkpoint 2 upper balcony
      { pos: [0, 3.9, -98], size: [9.8, 0.9, 12], kind: 'wood' },
      // Grand ascending boost runway
      { pos: [0, 5.1, -112], size: [6.4, 0.9, 15], rot: [0.16, 0, 0], kind: 'boost' },
      { pos: [0, 6.6, -123], size: [6.4, 0.9, 7.2], rot: [0.24, 0, 0], kind: 'ramp' },
      // Grand Golden Sky Citadel Finish Plaza!
      { pos: [0, 7.9, -142], size: [13.5, 0.9, 18], kind: 'wood' },
    ],
    props: [
      { kind: 'torch', pos: [-4.2, 0.0, 3.2] },
      { kind: 'torch', pos: [4.2, 0.0, 3.2] },
      { kind: 'hurdle', pos: [0, 1.1, -36] },
      { kind: 'torch', pos: [-4.2, 1.7, -52] },
      { kind: 'torch', pos: [4.2, 1.7, -52] },
      { kind: 'torch', pos: [-5.8, 8.35, -135] },
      { kind: 'torch', pos: [5.8, 8.35, -135] },
      { kind: 'crate', pos: [4.8, 8.35, -138], stampColor: 'red', scale: 1.1 },
      { kind: 'crate', pos: [4.8, 9.45, -138], stampColor: 'blue', scale: 0.95, rotY: 0.2 },
      { kind: 'crate', pos: [-4.8, 8.35, -138], stampColor: 'blue', scale: 1.1 },
      { kind: 'cone', pos: [-3.4, 8.35, -135] },
      { kind: 'cone', pos: [3.4, 8.35, -135] },
    ],
    collectibles: [
      [0, 1.5, -20],
      [0, 1.5, -26],
      [2.4, 3.6, -70],
      [-2.4, 4.4, -84],
      [0, 8.2, -130],
      [0, 9.6, -134],
    ],
  },
];

export const WIPEOUT_MEMES = [
  'NO SHOT!! 谁写的物理引擎?!',
  'BRO 奶酪轮直接侧躺摆烂了！',
  '牛顿看了都沉默……',
  '手速跟不上倾角啊兄弟！',
  '再反打 0.01 秒就救回来了！',
  '掉进云海里洗个云朵澡 ☁️',
  'xQc 已经开始疯狂喊 countersteer！',
];
