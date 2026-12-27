export type WheelId =
  | 'rolly_cheese'
  | 'donut'
  | 'cookie_tin'
  | 'bottle_cap'
  | 'red_wax_cheese';

export interface WheelSpec {
  id: WheelId;
  name: string;
  englishName: string;
  radius: number;
  thickness: number;
  driveTorque: number;
  maxSpeed: number;
  turnRate: number;
  lateralGrip: number;
  balanceSensitivity: number;
  jumpMultiplier: number;
  restitution: number;
  wallGrip: number;
  description: string;
  accentColor: string;
  crumbColor: string;
}

export type PlatformKind = 'wood' | 'wall_ride' | 'ramp' | 'boost' | 'hazard' | 'porcelain' | 'paddle';

export type PlatformMotion =
  | { kind: 'slide'; axis: [number, number, number]; amplitude: number; speed: number; phase?: number }
  | { kind: 'orbit'; center: [number, number, number]; radius: number; speed: number; phase?: number; faceCenter?: boolean }
  | { kind: 'bob'; amplitude: number; speed: number; phase?: number };

export interface KitchenPalette {
  liquidDeep: string;
  liquidMid: string;
  liquidBright: string;
  liquidFoam: string;
  liquidSplashColor: string;
  wallTop: string;
  wallMid: string;
  wallBottom: string;
  hemiSky: string;
  hemiGround: string;
  hemiIntensity: number;
  lanternColor: string;
  hasPorcelainBasin?: boolean;
  basinCenter?: [number, number, number];
  basinOuterRadius?: number;
  basinInnerRadius?: number;
  hallLayout: 'circular' | 'corridor';
  hallZRange?: [number, number];
  hallHalfWidth?: number;
  waterCenter?: [number, number, number];
  waterSize?: [number, number];
}

export interface PlatformDef {
  pos: [number, number, number];
  size: [number, number, number];
  rot?: [number, number, number];
  kind: PlatformKind;
  /** For wall_ride panels: normal X sign (+1 faces +X, -1 faces -X) */
  wallNormalSign?: number;
  motion?: PlatformMotion;
}

export interface PropDef {
  kind: 'torch' | 'crate' | 'cone' | 'hurdle';
  pos: [number, number, number];
  rotY?: number;
  scale?: number;
  stampColor?: 'red' | 'blue';
}

export interface CheckpointDef {
  pos: [number, number, number];
  spawnYaw: number;
}

export interface LevelDef {
  index: number;
  id: string;
  title: string;
  subtitle: string;
  loreQuote: string;
  theme?: 'sky_planks' | 'indoor_kitchen';
  difficulty?: 1 | 2 | 3 | 4 | 5;
  difficultyLabel?: string;
  kitchenStyle?: KitchenPalette;
  wheelId: WheelId;
  skyTopColor: string;
  skyHorizonColor: string;
  cloudColor: string;
  fogColor: string;
  fogNear: number;
  fogFar: number;
  sunColor: string;
  sunIntensity: number;
  cloudY: number;
  waterY?: number;
  killY: number;
  spawnPos: [number, number, number];
  spawnYaw: number;
  goalPos: [number, number, number];
  checkpoints: CheckpointDef[];
  platforms: PlatformDef[];
  props: PropDef[];
  collectibles: [number, number, number][];
}

export interface PhysicsTuning {
  driveScale: number;
  maxSpeedScale: number;
  turnScale: number;
  balanceSensitivity: number;
  gravityScale: number;
  jumpScale: number;
  wallRideGrip: number;
  frictionScale: number;
}

export const DEFAULT_TUNING: PhysicsTuning = {
  driveScale: 1.0,
  maxSpeedScale: 1.0,
  turnScale: 1.0,
  balanceSensitivity: 1.0,
  gravityScale: 1.0,
  jumpScale: 1.0,
  wallRideGrip: 1.0,
  frictionScale: 1.0,
};

export const TUNING_PRESETS: Record<
  'original' | 'chill' | 'chaos',
  { label: string; desc: string; tuning: PhysicsTuning }
> = {
  original: {
    label: '经典手感',
    desc: '经典倾角平衡与反打救车',
    tuning: { ...DEFAULT_TUNING },
  },
  chill: {
    label: '丝滑爽玩',
    desc: '超稳不倒，轻松集齐奶酪',
    tuning: {
      driveScale: 1.15,
      maxSpeedScale: 1.05,
      turnScale: 1.12,
      balanceSensitivity: 0.45,
      gravityScale: 0.92,
      jumpScale: 1.18,
      wallRideGrip: 1.35,
      frictionScale: 1.25,
    },
  },
  chaos: {
    label: '极速混沌',
    desc: '低重力狂飙，牛顿已下线',
    tuning: {
      driveScale: 1.6,
      maxSpeedScale: 1.5,
      turnScale: 1.4,
      balanceSensitivity: 1.45,
      gravityScale: 0.72,
      jumpScale: 1.5,
      wallRideGrip: 1.6,
      frictionScale: 0.65,
    },
  },
};

export type GamePhase =
  | 'intro'
  | 'playing'
  | 'tipped_over'
  | 'fell_off'
  | 'level_clear'
  | 'all_clear';

export type CameraMode = 'standard' | 'close' | 'wide';

export interface HudSnapshot {
  levelIndex: number;
  wheelId: WheelId;
  phase: GamePhase;
  speed: number;
  maxSpeed: number;
  wheelLean: number;
  balanceZ: number;
  jumpCharge: number;
  isGrounded: boolean;
  isWallRiding: boolean;
  wallSide: number;
  checkpointIndex: number;
  totalCheckpoints: number;
  collectedCount: number;
  totalCollectibles: number;
  elapsedMs: number;
  falls: number;
  wipeoutMessage: string;
  progressPct: number;
  cameraMode: CameraMode;
  chargeRingX?: number;
  chargeRingY?: number;
  chargeRingVisible?: boolean;
  rendererBackend?: 'WebGPU' | 'WebGL2';
  leftFootActive?: boolean;
  rightFootActive?: boolean;
  customMouseName?: string | null;
  customWheelName?: string | null;
  levelTheme?: 'sky_planks' | 'indoor_kitchen';
  wheelSwitchNonce?: number;
}

export interface ControlInput {
  forward: number; // -1..1
  steer: number; // -1 (left) .. 1 (right)
  jumpHeld: boolean;
  leftFoot: boolean;
  rightFoot: boolean;
}
