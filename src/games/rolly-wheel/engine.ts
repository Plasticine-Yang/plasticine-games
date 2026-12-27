import * as THREE from 'three';
import { WebGPURenderer, PostProcessing, PMREMGenerator } from 'three/webgpu';
import { pass } from 'three/tsl';
import { bloom } from 'three/examples/jsm/tsl/display/BloomNode.js';
import { soundFX } from '../../shared/audio';
import { loadCustomGlbFromFile } from './assetLoader';
import { LEVELS, WHEEL_ORDER, WHEEL_SPECS, WIPEOUT_MEMES } from './levels';
import {
  buildContactShadowMesh,
  buildEnvironmentGroup,
  buildRollyMouseMesh,
  buildWheelMesh,
  createSkyEnvironmentScene,
  type BuiltEnvironment,
  type RollyMouseRig,
} from './meshes';
import { ParticleSystem } from './particles';
import { ensureRapierInit, RollyPhysicsWorld } from './physics';
import {
  DEFAULT_TUNING,
  type CameraMode,
  type ControlInput,
  type GamePhase,
  type HudSnapshot,
  type LevelDef,
  type PhysicsTuning,
  type WheelId,
  type WheelSpec,
} from './types';

export interface RollyEngineCallbacks {
  onHudUpdate: (snapshot: HudSnapshot) => void;
  onLevelWin: (levelIndex: number, timeMs: number, falls: number) => void;
  onFall: () => void;
}

const FIXED_DT = 1 / 60;
const CAMERA_OFFSETS: Record<CameraMode, { dist: number; height: number; lookAhead: number }> = {
  standard: { dist: 5.8, height: 3.05, lookAhead: 3.4 },
  close: { dist: 4.35, height: 2.35, lookAhead: 2.8 },
  wide: { dist: 9.2, height: 4.9, lookAhead: 4.4 },
};

export class RollyEngine {
  private container: HTMLElement;
  private callbacks: RollyEngineCallbacks;

  private renderer: WebGPURenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private postProcessing: PostProcessing | null = null;
  private rendererInitialized = false;
  private rendererBackend: 'WebGPU' | 'WebGL2' = 'WebGL2';

  private pmrem: PMREMGenerator | null = null;
  private envRT: THREE.RenderTarget | null = null;
  private hemiLight: THREE.HemisphereLight;
  private sunLight: THREE.DirectionalLight;
  private contactShadow: THREE.Mesh;
  private mouseFallShadow: THREE.Mesh;
  private particles: ParticleSystem;

  private physics: RollyPhysicsWorld | null = null;
  private env: BuiltEnvironment | null = null;
  private wheelPivot: THREE.Group;
  private wheelSpinGroup: THREE.Group;
  private wheelMesh: THREE.Group | null = null;
  private mouseRig: RollyMouseRig | null = null;

  private customMouseTemplate: THREE.Group | null = null;
  private customMouseAttached: THREE.Group | null = null;
  private customMouseName: string | null = null;
  private customWheelTemplate: THREE.Group | null = null;
  private customWheelAttached: THREE.Group | null = null;
  private customWheelName: string | null = null;
  private customWheelBaseExtent = 1.6;

  private currentLevelIdx = 0;
  private currentLevel: LevelDef = LEVELS[0];
  private currentWheel: WheelSpec = WHEEL_SPECS.red_wax_cheese;
  private phase: GamePhase = 'intro';
  private paused = false;
  private tuning: PhysicsTuning = { ...DEFAULT_TUNING };
  private cameraMode: CameraMode = 'standard';
  private wheelSwitchNonce = 0;
  private lastLeftFootDrive = 0;
  private lastRightFootDrive = 0;

  private keys = new Set<string>();
  private rafId: number | null = null;
  private lastTime = 0;
  private accumulator = 0;
  private elapsedMs = 0;
  private falls = 0;
  private checkpointIndex = -1;
  private collectedSet = new Set<number>();

  private wipeoutTimer = 0;
  private wipeoutDuration = 2.0;
  private wipeoutMessage = '';
  private tipDir = 1;
  private tipStartLean = 0;
  private tipDeckY = 0;
  private tipWheelPos = new THREE.Vector3();
  private tipSlideVel = new THREE.Vector3();
  private tipMouseStart = new THREE.Vector3();
  private tipSlapPlayed = false;
  private tipMouseSplatted = false;
  private lastVisualLeanAngle = 0;
  private prevJumpCharge = 0;
  private lastIntroSimTime = 0;
  private tumbleVel = new THREE.Vector3();
  private tumblePos = new THREE.Vector3();

  private lastHudPush = 0;
  private lastSpeed = 0;
  private crumbTimer = 0;
  private plankDistAccum = 0;
  private lastWheelPos = new THREE.Vector3();
  private disposed = false;

  private camPos = new THREE.Vector3(0, 4.5, 9);
  private camLook = new THREE.Vector3(0, 1, -3);
  private targetCamPos = new THREE.Vector3();
  private targetCamLook = new THREE.Vector3();
  private chargeAnchorWorld = new THREE.Vector3();
  private chargeProjVec = new THREE.Vector3();
  private camRightVec = new THREE.Vector3();

  private onKeyDownBound: (e: KeyboardEvent) => void;
  private onKeyUpBound: (e: KeyboardEvent) => void;
  private onResizeBound: () => void;

  constructor(container: HTMLElement, callbacks: RollyEngineCallbacks) {
    this.container = container;
    this.callbacks = callbacks;

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;

    this.renderer = new WebGPURenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(w, h);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.02;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();

    this.camera = new THREE.PerspectiveCamera(52, w / h, 0.1, 360);

    // Bright airy Pixar daylight sky fill + warm cedar bounce so shadows stay luminous!
    this.hemiLight = new THREE.HemisphereLight('#c4dcf8', '#ad825a', 0.78);
    this.scene.add(this.hemiLight);

    this.sunLight = new THREE.DirectionalLight('#ffecd0', 2.45);
    this.sunLight.castShadow = true;
    this.sunLight.shadow.mapSize.set(2048, 2048);
    this.sunLight.shadow.bias = -0.0004;
    this.sunLight.shadow.normalBias = 0.032;
    this.sunLight.shadow.camera.near = 2;
    this.sunLight.shadow.camera.far = 95;
    const frustum = 22;
    this.sunLight.shadow.camera.left = -frustum;
    this.sunLight.shadow.camera.right = frustum;
    this.sunLight.shadow.camera.top = frustum;
    this.sunLight.shadow.camera.bottom = -frustum;
    this.scene.add(this.sunLight);
    this.scene.add(this.sunLight.target);

    // Two-node wheel hierarchy prevents Euler YXZ clipping when tipped flat onto the deck
    this.wheelPivot = new THREE.Group();
    this.wheelPivot.rotation.order = 'YXZ';
    this.wheelSpinGroup = new THREE.Group();
    this.wheelPivot.add(this.wheelSpinGroup);
    this.scene.add(this.wheelPivot);

    // Contact-occlusion shadow blobs right beneath the wheel and sprawled mouse
    this.contactShadow = buildContactShadowMesh();
    this.scene.add(this.contactShadow);
    this.mouseFallShadow = buildContactShadowMesh();
    this.mouseFallShadow.visible = false;
    this.scene.add(this.mouseFallShadow);

    this.particles = new ParticleSystem();
    this.particles.group.userData.noAO = true;
    this.scene.add(this.particles.group);

    this.onKeyDownBound = this.handleKeyDown.bind(this);
    this.onKeyUpBound = this.handleKeyUp.bind(this);
    this.onResizeBound = this.handleResize.bind(this);

    window.addEventListener('keydown', this.onKeyDownBound);
    window.addEventListener('keyup', this.onKeyUpBound);
    window.addEventListener('resize', this.onResizeBound);
  }

  public async init(startLevel = 0): Promise<void> {
    await Promise.all([ensureRapierInit(), this.renderer.init()]);
    this.rendererInitialized = true;
    if (this.disposed) {
      try {
        this.renderer.dispose();
      } catch {
        // ignore
      }
      return;
    }

    this.rendererBackend = (
      this.renderer.backend as { isWebGPUBackend?: boolean } | undefined
    )?.isWebGPUBackend
      ? 'WebGPU'
      : 'WebGL2';

    this.pmrem = new PMREMGenerator(this.renderer);

    try {
      const scenePass = pass(this.scene, this.camera);
      const sceneColor = scenePass.getTextureNode('output');
      const bloomPass = bloom(sceneColor, 0.09, 0.35, 1.08);
      this.postProcessing = new PostProcessing(this.renderer);
      this.postProcessing.outputNode = sceneColor.add(bloomPass);
    } catch (err) {
      console.warn('[RollyEngine] TSL PostProcessing setup failed, using direct render:', err);
      this.postProcessing = null;
    }

    this.loadLevel(startLevel, true);
    this.lastTime = performance.now();
    this.loop(this.lastTime);
  }

  private bakeSkyIBL(level: LevelDef): void {
    if (!this.pmrem) return;
    if (this.envRT) {
      this.envRT.dispose();
      this.envRT = null;
    }
    const envScene = createSkyEnvironmentScene(level);
    this.envRT = this.pmrem.fromScene(envScene, 0.03);
    this.scene.environment = this.envRT.texture;
    this.scene.environmentIntensity = 0.75;
    this.disposeObject3D(envScene);
  }

  public loadLevel(index: number, showIntro = true): void {
    const safeIdx = Math.max(0, Math.min(LEVELS.length - 1, index));
    this.currentLevelIdx = safeIdx;
    this.currentLevel = LEVELS[safeIdx];
    this.currentWheel = WHEEL_SPECS[this.currentLevel.wheelId];

    this.clearLevelScene();
    this.bakeSkyIBL(this.currentLevel);

    this.scene.background = new THREE.Color(this.currentLevel.skyHorizonColor);
    // Crisp linear distance fog keeps foreground wood & shadows punchy with zero washout!
    this.scene.fog = new THREE.Fog(
      this.currentLevel.fogColor,
      this.currentLevel.fogNear,
      this.currentLevel.fogFar
    );

    const ks = this.currentLevel.kitchenStyle;
    if (ks) {
      this.hemiLight.color.set(ks.hemiSky);
      this.hemiLight.groundColor.set(ks.hemiGround);
      this.hemiLight.intensity = ks.hemiIntensity;
    } else if (this.currentLevel.theme === 'indoor_kitchen') {
      this.hemiLight.color.set('#e5c9a3');
      this.hemiLight.groundColor.set('#2d1f15');
      this.hemiLight.intensity = 0.64;
    } else {
      this.hemiLight.color.set('#c4dcf8');
      this.hemiLight.groundColor.set('#ad825a');
      this.hemiLight.intensity = 0.78;
    }

    this.sunLight.color.set(this.currentLevel.sunColor);
    this.sunLight.intensity = this.currentLevel.sunIntensity;

    this.env = buildEnvironmentGroup(this.currentLevel);
    this.scene.add(this.env.group);

    this.wheelMesh = buildWheelMesh(this.currentWheel);
    this.wheelSpinGroup.add(this.wheelMesh);
    this.applyCustomWheelAttachment();
    this.wheelSpinGroup.rotation.set(0, 0, 0);
    this.wheelPivot.position.set(...this.currentLevel.spawnPos);
    this.wheelPivot.rotation.order = 'YXZ';
    this.wheelPivot.rotation.set(0, this.currentLevel.spawnYaw, 0);
    this.lastVisualLeanAngle = 0;

    this.mouseRig = buildRollyMouseMesh(safeIdx === LEVELS.length - 1);
    this.applyCustomMouseAttachment();
    this.resetMouseFallPose();
    this.scene.add(this.mouseRig.root);
    this.mouseFallShadow.visible = false;

    this.physics = new RollyPhysicsWorld(this.currentLevel, this.currentWheel);
    this.particles.clear();
    this.collectedSet.clear();

    this.checkpointIndex = -1;
    this.elapsedMs = 0;
    this.falls = 0;
    this.lastSpeed = 0;
    this.lastLeftFootDrive = 0;
    this.lastRightFootDrive = 0;
    this.plankDistAccum = 0;
    this.wipeoutTimer = 0;
    this.wipeoutMessage = '';
    this.prevJumpCharge = 0;
    this.phase = showIntro ? 'intro' : 'playing';

    const [sx, sy, sz] = this.currentLevel.spawnPos;
    const spawnYaw = this.currentLevel.spawnYaw;
    const fwdX = -Math.sin(spawnYaw);
    const fwdZ = -Math.cos(spawnYaw);
    const rightX = Math.cos(spawnYaw);
    const rightZ = -Math.sin(spawnYaw);
    this.lastWheelPos.set(sx, sy, sz);
    this.updateSunTarget(sx, sy, sz);
    this.updateContactShadow(sx, sy, sz, true, 0);
    this.camPos.set(
      sx - fwdX * 6.2 + rightX * 0.6,
      sy + 3.4,
      sz - fwdZ * 6.2 + rightZ * 0.6
    );
    this.camLook.set(sx + fwdX * 3.6, sy + 0.9, sz + fwdZ * 3.6);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);

    this.updateMousePlacement(new THREE.Vector3(sx, sy, sz), spawnYaw, 0, 0, 0, 0, 0, 0, true, 0);
    this.pushHud(true);
  }

  public setWheel(wheelId: WheelId): void {
    const spec = WHEEL_SPECS[wheelId];
    if (!spec || spec.id === this.currentWheel.id) return;
    this.currentWheel = spec;

    this.detachCustomWheel();
    if (this.wheelMesh) {
      this.wheelSpinGroup.remove(this.wheelMesh);
      this.disposeObject3D(this.wheelMesh);
    }
    this.wheelMesh = buildWheelMesh(spec);
    this.wheelSpinGroup.add(this.wheelMesh);
    this.applyCustomWheelAttachment();

    this.physics?.setWheel(spec);
    this.pushHud(true);
  }

  public returnToBuilding(): void {
    soundFX.unlock();
    if (this.currentLevelIdx !== 0) {
      this.loadLevel(0, false);
    } else {
      this.checkpointIndex = -1;
      this.respawnAtCheckpoint();
    }
  }

  public async loadCustomMouseGlb(file: File): Promise<string> {
    const { group, name } = await loadCustomGlbFromFile(file, 1.05, true);
    if (this.disposed) {
      this.disposeObject3D(group);
      return name;
    }
    this.detachCustomMouse();
    if (this.customMouseTemplate) {
      this.disposeObject3D(this.customMouseTemplate);
    }
    this.customMouseTemplate = group;
    this.customMouseName = name;
    this.applyCustomMouseAttachment();
    this.pushHud(true);
    return name;
  }

  public resetCustomMouse(): void {
    this.detachCustomMouse();
    if (this.customMouseTemplate) {
      this.disposeObject3D(this.customMouseTemplate);
      this.customMouseTemplate = null;
    }
    this.customMouseName = null;
    this.setDefaultMouseVisible(true);
    this.pushHud(true);
  }

  public async loadCustomWheelGlb(file: File): Promise<string> {
    const baseExtent = this.currentWheel.radius * 2;
    const { group, name } = await loadCustomGlbFromFile(file, baseExtent, false);
    if (this.disposed) {
      this.disposeObject3D(group);
      return name;
    }
    this.detachCustomWheel();
    if (this.customWheelTemplate) {
      this.disposeObject3D(this.customWheelTemplate);
    }
    this.customWheelTemplate = group;
    this.customWheelBaseExtent = baseExtent;
    this.customWheelName = name;
    this.applyCustomWheelAttachment();
    this.pushHud(true);
    return name;
  }

  public resetCustomWheel(): void {
    this.detachCustomWheel();
    if (this.customWheelTemplate) {
      this.disposeObject3D(this.customWheelTemplate);
      this.customWheelTemplate = null;
    }
    this.customWheelName = null;
    if (this.wheelMesh) {
      this.wheelMesh.visible = true;
    }
    this.pushHud(true);
  }

  private setDefaultMouseVisible(visible: boolean): void {
    if (!this.mouseRig) return;
    for (const child of this.mouseRig.bodyGroup.children) {
      if (child === this.customMouseAttached) continue;
      child.visible = visible;
    }
  }

  private detachCustomMouse(): void {
    if (this.customMouseAttached && this.customMouseAttached.parent) {
      this.customMouseAttached.parent.remove(this.customMouseAttached);
    }
    this.customMouseAttached = null;
  }

  private applyCustomMouseAttachment(): void {
    this.detachCustomMouse();
    if (!this.mouseRig) return;
    if (!this.customMouseTemplate) {
      this.setDefaultMouseVisible(true);
      return;
    }
    this.setDefaultMouseVisible(false);
    const clone = this.customMouseTemplate.clone(true);
    this.mouseRig.bodyGroup.add(clone);
    this.customMouseAttached = clone;
  }

  private detachCustomWheel(): void {
    if (this.customWheelAttached && this.customWheelAttached.parent) {
      this.customWheelAttached.parent.remove(this.customWheelAttached);
    }
    this.customWheelAttached = null;
  }

  private applyCustomWheelAttachment(): void {
    this.detachCustomWheel();
    if (!this.customWheelTemplate) {
      if (this.wheelMesh) this.wheelMesh.visible = true;
      return;
    }
    if (this.wheelMesh) this.wheelMesh.visible = false;
    const clone = this.customWheelTemplate.clone(true);
    const scale = (this.currentWheel.radius * 2) / Math.max(0.01, this.customWheelBaseExtent);
    clone.scale.multiplyScalar(scale);
    this.wheelSpinGroup.add(clone);
    this.customWheelAttached = clone;
  }

  public startPlaying(): void {
    soundFX.unlock();
    if (this.phase === 'intro') {
      if (this.physics && this.lastIntroSimTime > 0) {
        this.physics.snapSimTime(this.lastIntroSimTime);
      }
      this.phase = 'playing';
      this.pushHud(true);
    }
  }

  public respawnAtCheckpoint(): void {
    if (!this.physics) return;
    soundFX.unlock();
    const cp = this.checkpointIndex >= 0 ? this.currentLevel.checkpoints[this.checkpointIndex] : null;
    const pos = cp ? cp.pos : this.currentLevel.spawnPos;
    const yaw = cp ? cp.spawnYaw : this.currentLevel.spawnYaw;
    this.physics.resetTo(pos, yaw);
    this.lastWheelPos.set(...pos);
    this.wheelPivot.position.set(...pos);
    this.wheelPivot.rotation.set(0, yaw, 0);
    this.wheelSpinGroup.rotation.set(0, 0, 0);
    this.lastVisualLeanAngle = 0;
    this.resetMouseFallPose();
    this.mouseFallShadow.visible = false;
    this.lastLeftFootDrive = 0;
    this.lastRightFootDrive = 0;
    this.wipeoutTimer = 0;
    this.wipeoutMessage = '';
    this.prevJumpCharge = 0;
    this.phase = 'playing';
    this.pushHud(true);
  }

  private recoverFromTipOver(): void {
    if (!this.physics) return;
    this.physics.popUprightInPlace();
    this.resetMouseFallPose();
    this.mouseFallShadow.visible = false;
    this.lastVisualLeanAngle = 0;
    this.wipeoutMessage = '';
    this.wipeoutTimer = 0;
    this.phase = 'playing';
    this.pushHud(true);
  }

  private resetMouseFallPose(): void {
    if (!this.mouseRig) return;
    (this.mouseRig as { setFallPose?: (p: number, d: number, s: number) => void }).setFallPose?.(
      0,
      1,
      0
    );
    this.mouseRig.leftArm.rotation.x = 0;
    this.mouseRig.rightArm.rotation.x = 0;
    this.mouseRig.bodyGroup.scale.set(1, 1, 1);
  }

  public setPaused(p: boolean): void {
    this.paused = p;
    if (p) soundFX.stopRollSound();
  }

  public setTuning(t: PhysicsTuning): void {
    this.tuning = { ...t };
  }

  public cycleCamera(): void {
    const order: CameraMode[] = ['standard', 'close', 'wide'];
    this.cameraMode = order[(order.indexOf(this.cameraMode) + 1) % order.length];
    this.pushHud(true);
  }

  private updateSunTarget(x: number, y: number, z: number): void {
    if (this.currentLevel.theme === 'indoor_kitchen') {
      // Front-right arched window backlight creates dramatic silhouette & diagonal shadow across white porcelain rim
      this.sunLight.position.set(x + 16, y + 20, z - 22);
    } else {
      // Low ~27° golden-hour sun angle casts dramatic long diagonal shadows!
      this.sunLight.position.set(x + 26, y + 15.5, z + 13);
    }
    this.sunLight.target.position.set(x, y, z);
    this.sunLight.target.updateMatrixWorld();
  }

  private updateContactShadow(
    x: number,
    y: number,
    z: number,
    grounded: boolean,
    lean: number,
    deckY?: number
  ): void {
    this.contactShadow.visible = grounded;
    if (!grounded) return;
    const surfaceY = deckY ?? y - this.currentWheel.radius;
    this.contactShadow.position.set(x, surfaceY + 0.025, z);
    const stretch = 1 + Math.abs(lean) * 0.45;
    this.contactShadow.scale.set(
      this.currentWheel.radius * 1.15 * stretch,
      this.currentWheel.radius * 1.35,
      1
    );
  }

  private clearLevelScene(): void {
    if (this.physics) {
      this.physics.dispose();
      this.physics = null;
    }
    if (this.env) {
      this.scene.remove(this.env.group);
      this.disposeObject3D(this.env.group);
      this.env = null;
    }
    this.detachCustomWheel();
    if (this.wheelMesh) {
      this.wheelSpinGroup.remove(this.wheelMesh);
      this.disposeObject3D(this.wheelMesh);
      this.wheelMesh = null;
    }
    this.detachCustomMouse();
    if (this.mouseRig) {
      this.scene.remove(this.mouseRig.root);
      this.disposeObject3D(this.mouseRig.root);
      this.mouseRig = null;
    }
  }

  private disposeObject3D(obj: THREE.Object3D): void {
    const seenGeo = new Set<THREE.BufferGeometry>();
    const seenMat = new Set<THREE.Material>();
    const seenTex = new Set<THREE.Texture>();

    obj.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        if (!seenGeo.has(child.geometry)) {
          seenGeo.add(child.geometry);
          child.geometry.dispose();
        }
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        for (const m of mats) {
          if (seenMat.has(m)) continue;
          seenMat.add(m);
          if (m instanceof THREE.MeshStandardMaterial || m instanceof THREE.MeshPhysicalMaterial) {
            for (const tex of [m.map, m.normalMap, m.bumpMap, m.roughnessMap, m.emissiveMap]) {
              if (tex && !seenTex.has(tex)) {
                seenTex.add(tex);
                tex.dispose();
              }
            }
          } else if (m instanceof THREE.MeshBasicMaterial && m.map && !seenTex.has(m.map)) {
            seenTex.add(m.map);
            m.map.dispose();
          }
          m.dispose();
        }
      }
    });
  }

  private handleKeyDown(e: KeyboardEvent): void {
    const tag = (e.target as HTMLElement | null)?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA') return;

    const code = e.code;
    if (
      code === 'Space' ||
      code === 'ArrowUp' ||
      code === 'ArrowDown' ||
      code === 'ArrowLeft' ||
      code === 'ArrowRight'
    ) {
      e.preventDefault();
    }

    soundFX.unlock();
    this.keys.add(code);

    if (
      this.phase === 'intro' &&
      (code === 'Space' ||
        code === 'Enter' ||
        code === 'KeyW' ||
        code === 'KeyQ' ||
        code === 'KeyE')
    ) {
      this.startPlaying();
    }
    if (code === 'KeyQ' || code === 'KeyE') {
      this.pushHud(true);
    }
    if (!e.ctrlKey && !e.metaKey && !e.altKey && /^Digit[1-5]$/.test(code)) {
      const idx = Number(code.charAt(5)) - 1;
      const targetWheelId = WHEEL_ORDER[idx];
      if (targetWheelId) {
        const spec = WHEEL_SPECS[targetWheelId];
        this.setWheel(targetWheelId);
        this.wheelSwitchNonce += 1;
        this.particles.emitCrumbs(this.wheelPivot.position.clone(), spec.crumbColor, 10);
        soundFX.playCheesePickup(idx);
        this.pushHud(true);
      }
      return;
    }
    if (code === 'KeyB' && !e.repeat) {
      this.returnToBuilding();
      return;
    }
    if (this.phase === 'tipped_over' && (code === 'Space' || code === 'KeyR')) {
      const elapsed = this.wipeoutDuration - this.wipeoutTimer;
      if (elapsed >= 0.75) {
        this.recoverFromTipOver();
      }
      return;
    }
    if (code === 'KeyR' && (this.phase === 'playing' || this.phase === 'fell_off')) {
      this.respawnAtCheckpoint();
    }
    if (code === 'KeyC') {
      this.cycleCamera();
    }
  }

  private handleKeyUp(e: KeyboardEvent): void {
    this.keys.delete(e.code);
    if (e.code === 'KeyQ' || e.code === 'KeyE') {
      this.pushHud(true);
    }
  }

  private handleResize(): void {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
  }

  private readInput(): ControlInput {
    const forward =
      (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) -
      (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);
    const steer =
      (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) -
      (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);
    const jumpHeld = this.keys.has('Space');
    const leftFoot = this.keys.has('KeyQ');
    const rightFoot = this.keys.has('KeyE');
    return { forward, steer, jumpHeld, leftFoot, rightFoot };
  }

  private loop(now: number): void {
    if (this.disposed) return;
    this.rafId = requestAnimationFrame((t) => this.loop(t));

    const rawDt = (now - this.lastTime) / 1000;
    this.lastTime = now;
    const dt = Math.min(0.05, Math.max(0, rawDt));

    if (!this.paused) {
      this.accumulator += dt;
      while (this.accumulator >= FIXED_DT) {
        this.fixedUpdate(FIXED_DT);
        this.accumulator -= FIXED_DT;
      }
      this.particles.update(dt);

      if (this.env) {
        this.env.cloudUniforms.uTime.value += dt;
        const isIdlePreview =
          this.phase === 'intro' || this.phase === 'level_clear' || this.phase === 'all_clear';
        const simTime = isIdlePreview ? now * 0.001 : (this.physics?.simTime ?? 0);
        if (isIdlePreview) {
          this.lastIntroSimTime = simTime;
        }
        (
          this.env as BuiltEnvironment & {
            update?: (dt: number, elapsedSec: number, simTime?: number) => void;
          }
        ).update?.(dt, now * 0.001, simTime);
        this.env.goalHalo.rotation.z += dt * 1.1;
        this.env.goalHalo.rotation.y += dt * 0.55;

        for (let i = 0; i < this.env.torchFlames.length; i++) {
          const f = this.env.torchFlames[i];
          const flick = 0.88 + Math.sin(now * 0.015 + i * 2.1) * 0.16;
          f.scale.set(0.95, flick, 0.95);
        }

        for (let i = 0; i < this.env.collectibleMeshes.length; i++) {
          if (this.collectedSet.has(i)) continue;
          const w = this.env.collectibleMeshes[i];
          w.rotation.y += dt * 2.1;
          w.position.y = this.currentLevel.collectibles[i][1] + Math.sin(now * 0.0038 + i) * 0.18;
        }
      }
    }

    if (this.postProcessing) {
      try {
        this.postProcessing.render();
      } catch (err) {
        console.warn('[RollyEngine] PostProcessing render failed, falling back to direct render:', err);
        try {
          this.postProcessing.dispose();
        } catch {
          // ignore
        }
        this.postProcessing = null;
        this.renderer.render(this.scene, this.camera);
      }
    } else {
      this.renderer.render(this.scene, this.camera);
    }

    const currCharge = this.physics?.jumpCharge ?? 0;
    const chargeActive = this.phase === 'playing' && currCharge > 0.005;
    const chargeJustCleared = currCharge <= 0.005 && this.prevJumpCharge > 0.005;
    this.prevJumpCharge = currCharge;

    if (chargeActive || chargeJustCleared) {
      this.pushHud(true);
    } else if (now - this.lastHudPush >= 50) {
      this.pushHud(false);
    }
  }

  private fixedUpdate(dt: number): void {
    if (!this.physics || !this.wheelMesh || !this.mouseRig) return;

    if (this.phase === 'intro' || this.phase === 'level_clear' || this.phase === 'all_clear') {
      soundFX.stopRollSound();
      this.mouseFallShadow.visible = false;
      const pos = this.wheelPivot.position;
      this.updateSunTarget(pos.x, pos.y, pos.z);
      this.updateContactShadow(pos.x, pos.y, pos.z, true, 0);
      this.updateMousePlacement(
        pos,
        this.physics.heading,
        0,
        0,
        0,
        0,
        0,
        0,
        true,
        performance.now() * 0.0022
      );
      const heading = this.physics.heading;
      const sway = Math.sin(performance.now() * 0.0005) * 0.28;
      const dist = this.phase === 'intro' ? 5.9 : 7.8;
      const backAngle = heading + sway;
      const fwdX = -Math.sin(heading);
      const fwdZ = -Math.cos(heading);
      this.targetCamPos.set(
        pos.x + Math.sin(backAngle) * dist,
        pos.y + 3.0,
        pos.z + Math.cos(backAngle) * dist
      );
      this.targetCamLook.set(pos.x + fwdX * 2.6, pos.y + 0.95, pos.z + fwdZ * 2.6);
      this.camPos.lerp(this.targetCamPos, 0.07);
      this.camLook.lerp(this.targetCamLook, 0.09);
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.camLook);
      return;
    }

    if (this.phase === 'tipped_over') {
      soundFX.stopRollSound();
      this.wipeoutTimer -= dt;
      const elapsed = Math.max(0, this.wipeoutDuration - this.wipeoutTimer);

      // Slowly damp horizontal momentum so the fallen cheese slides just slightly along the planks
      this.tipSlideVel.multiplyScalar(Math.exp(-4.8 * dt));
      this.tipWheelPos.addScaledVector(this.tipSlideVel, dt);

      const fwdX = -Math.sin(this.physics.heading);
      const fwdZ = -Math.cos(this.physics.heading);
      const rightX = Math.cos(this.physics.heading);
      const rightZ = -Math.sin(this.physics.heading);

      // 1. Cheese wheel flop: smooth gravity acceleration to flat on the planks + juicy 2-bounce coin clatter!
      const wheelT = Math.min(1, elapsed / 0.42);
      const wheelEase = wheelT * wheelT;
      const targetZ = -this.tipDir * (Math.PI / 2);
      let wheelRotZ = this.tipStartLean + (targetZ - this.tipStartLean) * wheelEase;
      let bounceY = 0;

      if (elapsed >= 0.42) {
        const bt = elapsed - 0.42;
        const clatter = Math.sin(bt * 24) * Math.exp(-bt * 6.5) * 0.13;
        wheelRotZ = targetZ + clatter;
        // Keep wheel edge above the wood surface during the coin-clatter wobble
        bounceY =
          Math.abs(Math.sin(bt * 16)) * Math.exp(-bt * 7.2) * 0.08 +
          Math.sin(Math.abs(clatter)) * this.currentWheel.radius * 0.28;
        if (!this.tipSlapPlayed) {
          this.tipSlapPlayed = true;
          soundFX.playWoodThud(0.85);
          this.particles.emitCrumbs(
            new THREE.Vector3(this.tipWheelPos.x, this.tipDeckY + 0.08, this.tipWheelPos.z),
            this.currentWheel.crumbColor,
            7
          );
        }
      }

      const halfT = this.currentWheel.thickness * 0.5;
      const wheelCenterX = this.tipWheelPos.x - rightX * this.tipDir * 0.14 * wheelEase;
      const wheelCenterZ = this.tipWheelPos.z - rightZ * this.tipDir * 0.14 * wheelEase;
      const wheelY =
        this.tipWheelPos.y +
        (this.tipDeckY + halfT - this.tipWheelPos.y) * wheelEase +
        bounceY;

      this.wheelPivot.position.set(wheelCenterX, wheelY, wheelCenterZ);
      this.wheelPivot.rotation.order = 'YXZ';
      this.wheelPivot.rotation.set(0, this.physics.heading, wheelRotZ);
      // Spin stays cleanly around the wheel's own axle — zero deck clipping at any angle!
      this.wheelSpinGroup.rotation.x = -this.physics.wheelSpinAngle;

      // Grounded wide shadow directly underneath the flat cheese wheel
      this.contactShadow.visible = true;
      this.contactShadow.position.set(wheelCenterX, this.tipDeckY + 0.025, wheelCenterZ);
      const flatBlend = 1 + wheelEase * 0.87;
      this.contactShadow.scale.set(
        this.currentWheel.radius * 1.15 * flatBlend,
        this.currentWheel.radius * (1.35 + wheelEase * 0.8),
        1
      );

      // 2. Mouse tumble-off arc onto the planks beside the flat cheese wheel (side-by-side, zero overlap!)
      const mouseT = Math.min(1, elapsed / 0.38);
      const mouseEase = 1 - Math.pow(1 - mouseT, 2.2);
      const settle = Math.min(1, Math.max(0, elapsed - 0.38) / 0.25);

      const landX =
        wheelCenterX + rightX * this.tipDir * (this.currentWheel.radius + 0.56) + fwdX * 0.14;
      const landZ =
        wheelCenterZ + rightZ * this.tipDir * (this.currentWheel.radius + 0.56) + fwdZ * 0.14;
      const landY = this.tipDeckY + 0.16;

      const mouseX = this.tipMouseStart.x + (landX - this.tipMouseStart.x) * mouseEase;
      const mouseZ = this.tipMouseStart.z + (landZ - this.tipMouseStart.z) * mouseEase;
      const arcY = Math.sin(mouseT * Math.PI) * 0.58;
      const mouseY =
        this.tipMouseStart.y + (landY - this.tipMouseStart.y) * mouseEase + arcY;

      this.mouseRig.root.position.set(mouseX, mouseY, mouseZ);

      let wiggle = 0;
      if (elapsed >= 0.38) {
        const mt = elapsed - 0.38;
        if (!this.tipMouseSplatted) {
          this.tipMouseSplatted = true;
          soundFX.playWoodThud(0.45);
          this.particles.emitJumpPuff(new THREE.Vector3(landX, this.tipDeckY + 0.08, landZ));
        }
        const splat = Math.exp(-mt * 9.0);
        const squashY = 1 - Math.sin(Math.min(1, mt / 0.16) * Math.PI) * 0.24 * splat;
        const stretchXZ = 1 + (1 - squashY) * 0.65;
        this.mouseRig.bodyGroup.scale.set(stretchXZ, squashY, stretchXZ);
        wiggle = Math.sin(mt * 7.5) * Math.exp(-mt * 1.1) * 0.08;
      } else {
        this.mouseRig.bodyGroup.scale.set(1, 1, 1);
      }

      // Belly-down slumped sprawl so the bright red scarf bow stays clearly visible from behind
      this.mouseRig.root.rotation.order = 'YXZ';
      this.mouseRig.root.rotation.set(
        0.46 * mouseEase + wiggle * 0.6,
        this.physics.heading - this.tipDir * 0.38 * mouseEase,
        -this.tipDir * 0.32 * mouseEase + wiggle
      );

      // Fallback limb poses (applied before optional setFallPose so rig can refine/override cleanly)
      this.mouseRig.leftArm.rotation.z = (0.95 + wiggle * 1.5) * mouseEase;
      this.mouseRig.rightArm.rotation.z = (-0.95 - wiggle * 1.5) * mouseEase;
      this.mouseRig.leftArm.rotation.x = -0.38 * mouseEase;
      this.mouseRig.rightArm.rotation.x = -0.38 * mouseEase;
      this.mouseRig.leftEar.rotation.z =
        (0.58 + Math.sin(elapsed * 8.0) * 0.06 * settle) * mouseEase;
      this.mouseRig.rightEar.rotation.z =
        (-0.58 - Math.sin(elapsed * 8.0 + 1.0) * 0.06 * settle) * mouseEase;
      this.mouseRig.tail.rotation.y =
        Math.sin(elapsed * 5.2) * (0.28 + 0.16 * (1 - settle)) * mouseEase;
      this.mouseRig.scarfTails.rotation.x =
        0.22 + 0.18 * mouseEase + Math.sin(elapsed * 4.2) * 0.08;
      this.mouseRig.scarfTails.rotation.z = this.tipDir * 0.18 * mouseEase;
      this.mouseRig.leftFoot.position.z = -0.16 * mouseEase;
      this.mouseRig.leftFoot.position.y = 0.05;
      this.mouseRig.rightFoot.position.z = -0.12 * mouseEase;
      this.mouseRig.rightFoot.position.y = 0.05;

      (
        this.mouseRig as { setFallPose?: (p: number, d: number, s: number) => void }
      ).setFallPose?.(mouseT, this.tipDir, settle);

      // Second grounded shadow right under the sprawled mouse
      this.mouseFallShadow.visible = true;
      this.mouseFallShadow.position.set(mouseX, this.tipDeckY + 0.026, mouseZ);
      const shadowScale = 0.65 + 0.35 * mouseEase - arcY * 0.28;
      this.mouseFallShadow.scale.set(0.76 * shadowScale, 0.88 * shadowScale, 1);

      // Frame midpoint between flat cheese wheel and sprawled mouse (matching Image 2)
      const midX = (wheelCenterX + mouseX) * 0.5;
      const midZ = (wheelCenterZ + mouseZ) * 0.5;
      this.updateSunTarget(midX, this.tipDeckY, midZ);
      this.targetCamPos.set(midX - fwdX * 4.9, this.tipDeckY + 2.85, midZ - fwdZ * 4.9);
      this.targetCamLook.set(midX, this.tipDeckY + 0.48, midZ);
      this.camPos.lerp(this.targetCamPos, 0.1);
      this.camLook.lerp(this.targetCamLook, 0.12);
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.camLook);

      if (this.wipeoutTimer <= 0) {
        this.recoverFromTipOver();
      }
      return;
    }

    if (this.phase === 'fell_off') {
      soundFX.stopRollSound();
      this.contactShadow.visible = false;
      this.mouseFallShadow.visible = false;
      this.wipeoutTimer -= dt;
      this.tumbleVel.y -= 24 * dt;
      this.tumblePos.addScaledVector(this.tumbleVel, dt);
      this.mouseRig.root.position.copy(this.tumblePos);
      this.mouseRig.root.rotation.x += dt * 9;
      this.mouseRig.root.rotation.z += dt * 7;
      if (this.wipeoutTimer <= 0) {
        this.respawnAtCheckpoint();
      }
      return;
    }

    // PLAYING
    this.elapsedMs += dt * 1000;
    const input = this.readInput();
    const res = this.physics.step(dt, input, this.tuning);
    this.lastSpeed = res.speed;
    this.lastLeftFootDrive = res.leftFootDrive;
    this.lastRightFootDrive = res.rightFootDrive;

    // Distance-synced wooden plank-seam micro-taps!
    if (res.isGrounded && !res.isWallRiding) {
      const stepDist = Math.hypot(
        res.position.x - this.lastWheelPos.x,
        res.position.z - this.lastWheelPos.z
      );
      this.plankDistAccum += stepDist;
      if (this.plankDistAccum >= 1.05 && res.speed > 1.2) {
        this.plankDistAccum %= 1.05;
        soundFX.playPlankTick(Math.min(1, res.speed / 16));
      }
    }
    this.lastWheelPos.copy(res.position);

    this.wheelPivot.position.copy(res.position);
    this.wheelPivot.rotation.order = 'YXZ';
    const leanAngle = res.isWallRiding ? res.wallSide * 0.5 : -res.wheelLean * 0.85;
    this.wheelPivot.rotation.set(0, res.heading, leanAngle);
    this.wheelSpinGroup.rotation.x = -res.wheelSpinAngle;
    this.lastVisualLeanAngle = leanAngle;

    this.mouseFallShadow.visible = false;
    this.updateSunTarget(res.position.x, res.position.y, res.position.z);
    this.updateContactShadow(
      res.position.x,
      res.position.y,
      res.position.z,
      res.isGrounded && !res.isWallRiding,
      res.wheelLean,
      res.groundY
    );

    this.updateMousePlacement(
      res.position,
      res.heading,
      res.wheelLean,
      res.balanceZ,
      res.jumpCharge,
      res.speed,
      res.leftFootDrive,
      res.rightFootDrive,
      res.isGrounded || res.isWallRiding,
      this.elapsedMs * 0.0085
    );

    // Studio foley audio
    soundFX.updateRollSound(res.speed, res.isGrounded, res.isWallRiding);
    soundFX.updateChargeSound(res.jumpCharge);
    if (res.justFootStep) {
      soundFX.playPlankTick(0.45);
    }
    if (res.justJumped) {
      soundFX.playJump(res.jumpCharge);
      this.particles.emitJumpPuff(
        new THREE.Vector3(res.position.x, res.position.y - this.currentWheel.radius * 0.82, res.position.z)
      );
    }
    if (res.justLanded) {
      soundFX.playWoodThud(Math.min(1.2, Math.abs(res.velocity.y) / 14 + 0.35));
      this.particles.emitCrumbs(
        new THREE.Vector3(res.position.x, res.position.y - this.currentWheel.radius * 0.85, res.position.z),
        '#d6b38b',
        5
      );
    }
    if (res.justWallAttached) soundFX.playWallAttach();
    if (res.justBoosted) soundFX.playBoost();

    // Rolling crumbs / sparks
    this.crumbTimer -= dt;
    if (this.crumbTimer <= 0 && (res.isGrounded || res.isWallRiding) && res.speed > 5.0) {
      this.crumbTimer = res.isWallRiding ? 0.045 : 0.1;
      this.particles.emitCrumbs(
        new THREE.Vector3(res.position.x, res.position.y - this.currentWheel.radius * 0.72, res.position.z),
        res.isWallRiding ? '#fbbf24' : this.currentWheel.crumbColor,
        res.isWallRiding ? 3 : 1
      );
    }

    // Collectible floating cheese wedges
    if (this.env) {
      for (let i = 0; i < this.env.collectibleMeshes.length; i++) {
        if (this.collectedSet.has(i)) continue;
        const w = this.env.collectibleMeshes[i];
        if (res.position.distanceTo(w.position) < this.currentWheel.radius + 1.05) {
          this.collectedSet.add(i);
          w.visible = false;
          soundFX.playCheesePickup(this.collectedSet.size - 1);
          this.particles.emitConfetti(w.position.clone());
          this.pushHud(true);
        }
      }
    }

    // Checkpoints activation
    this.currentLevel.checkpoints.forEach((cp, idx) => {
      if (idx <= this.checkpointIndex) return;
      const dist = Math.hypot(res.position.x - cp.pos[0], res.position.z - cp.pos[2]);
      if (dist < 4.5 && Math.abs(res.position.y - cp.pos[1]) < 4.5) {
        this.checkpointIndex = idx;
        soundFX.playCheckpoint();
        const flag = this.env?.checkpointFlags[idx];
        if (flag && flag.material instanceof THREE.MeshStandardMaterial) {
          flag.material.color.set('#22c55e');
          flag.material.emissive.set('#16a34a');
          flag.material.emissiveIntensity = 0.4;
        }
        this.particles.emitConfetti(new THREE.Vector3(cp.pos[0], cp.pos[1] + 1.4, cp.pos[2]));
        this.pushHud(true);
      }
    });

    // Goal Arch trigger
    const [gx, gy, gz] = this.currentLevel.goalPos;
    if (Math.hypot(res.position.x - gx, res.position.z - gz) < 4.8 && Math.abs(res.position.y - gy) < 5.5) {
      soundFX.stopRollSound();
      soundFX.playLevelClear();
      this.particles.emitConfetti(new THREE.Vector3(gx, gy + 2, gz));
      this.phase = this.currentLevelIdx === LEVELS.length - 1 ? 'all_clear' : 'level_clear';
      this.callbacks.onLevelWin(this.currentLevelIdx, Math.round(this.elapsedMs), this.falls);
      this.pushHud(true);
      return;
    }

    // On-deck Tip-Over!
    if (res.tippedOver) {
      this.falls += 1;
      this.callbacks.onFall();
      this.tipDir = res.wheelLean >= 0 ? 1 : -1;
      this.tipStartLean = this.lastVisualLeanAngle;
      this.tipDeckY = res.groundY;
      this.tipWheelPos.copy(res.position);
      this.tipSlideVel.set(res.velocity.x * 0.28, 0, res.velocity.z * 0.28);
      this.tipMouseStart.copy(this.mouseRig.root.position);
      this.tipSlapPlayed = false;
      this.tipMouseSplatted = false;
      this.wipeoutDuration = 2.0;
      this.wipeoutTimer = this.wipeoutDuration;
      this.wipeoutMessage = WIPEOUT_MEMES[Math.floor(Math.random() * WIPEOUT_MEMES.length)];
      this.phase = 'tipped_over';
      soundFX.stopRollSound();
      soundFX.playTipOver();
      this.particles.emitCrumbs(res.position, this.currentWheel.crumbColor, 10);
      this.pushHud(true);
      return;
    }

    // Fell into the Grand Kitchen swirling liquid!
    if (res.fellInWater) {
      this.falls += 1;
      this.callbacks.onFall();
      this.wipeoutTimer = 1.05;
      const splashMessages: Record<string, string> = {
        'grand-kitchen-atrium': '掉进金色高汤盆啦 🍲',
        'espresso-cauldron-vortex': '掉进浓缩咖啡锅啦 ☕',
        'patisserie-wallride-oven': '掉进海盐焦糖锅啦 🍮',
        'grand-wine-cellar-drift': '掉进皇家红酒窖啦 🍷',
        'chefs-grand-banquet-spire': '掉进香槟喷泉啦 🥂',
      };
      this.wipeoutMessage = splashMessages[this.currentLevel.id] ?? '掉进厨房大水盆啦 💦';
      this.phase = 'fell_off';
      soundFX.stopRollSound();
      soundFX.playSplash();
      this.particles.emitSplash(
        new THREE.Vector3(res.position.x, this.currentLevel.waterY ?? res.position.y, res.position.z),
        this.currentLevel.kitchenStyle?.liquidSplashColor ?? '#d8a359'
      );
      this.tumblePos.copy(this.mouseRig.root.position);
      this.tumbleVel.set(res.velocity.x * 0.32, 7.2, res.velocity.z * 0.32);
      this.pushHud(true);
      return;
    }

    // Hit sizzling stove hazard
    if (res.hitHazard) {
      this.falls += 1;
      this.callbacks.onFall();
      this.wipeoutTimer = 1.1;
      this.wipeoutMessage = '被炽热炉灶烫到啦 🔥';
      this.phase = 'fell_off';
      soundFX.stopRollSound();
      soundFX.playTipOver();
      this.particles.emitCrumbs(res.position, '#ff6b2b', 14);
      this.tumblePos.copy(this.mouseRig.root.position);
      this.tumbleVel.set(res.velocity.x * 0.4, 8.8, res.velocity.z * 0.4);
      this.pushHud(true);
      return;
    }

    // Fell off kitchen deck into the void
    if (res.fellInVoid) {
      this.falls += 1;
      this.callbacks.onFall();
      this.wipeoutTimer = 1.1;
      this.wipeoutMessage = '掉进云海啦 ☁️';
      this.phase = 'fell_off';
      soundFX.stopRollSound();
      soundFX.playSplash();
      this.tumblePos.copy(this.mouseRig.root.position);
      this.tumbleVel.set(res.velocity.x * 0.4, 8.5, res.velocity.z * 0.4);
      this.pushHud(true);
      return;
    }

    // Cinema third-person chase camera
    const preset = CAMERA_OFFSETS[this.cameraMode];
    const fwdX = -Math.sin(res.heading);
    const fwdZ = -Math.cos(res.heading);
    this.targetCamPos.set(
      res.position.x - fwdX * preset.dist,
      res.position.y + preset.height,
      res.position.z - fwdZ * preset.dist
    );
    this.targetCamLook.set(
      res.position.x + fwdX * preset.lookAhead,
      res.position.y + 0.85,
      res.position.z + fwdZ * preset.lookAhead
    );
    this.camPos.lerp(this.targetCamPos, 0.13);
    this.camLook.lerp(this.targetCamLook, 0.17);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);

    const targetFov = 52 + Math.min(10, res.speed * 0.52);
    if (Math.abs(this.camera.fov - targetFov) > 0.15) {
      this.camera.fov += (targetFov - this.camera.fov) * 0.1;
      this.camera.updateProjectionMatrix();
    }
  }

  private updateMousePlacement(
    wheelPos: THREE.Vector3,
    heading: number,
    wheelLean: number,
    balanceZ: number,
    jumpCharge: number,
    speed: number,
    leftFootDrive: number,
    rightFootDrive: number,
    grounded: boolean,
    animTime: number
  ): void {
    if (!this.mouseRig) return;
    const tiltAngle = wheelLean * 0.72;
    const lateralOffset = Math.sin(tiltAngle) * (this.currentWheel.radius * 0.92);
    const heightOffset = Math.cos(tiltAngle) * (this.currentWheel.radius * 0.92);

    const rightX = Math.cos(heading);
    const rightZ = -Math.sin(heading);

    const airCrouch = grounded ? 0 : 1;
    this.mouseRig.root.position.set(
      wheelPos.x + rightX * lateralOffset,
      wheelPos.y + heightOffset - airCrouch * 0.16,
      wheelPos.z + rightZ * lateralOffset
    );
    this.mouseRig.root.rotation.order = 'YXZ';
    this.mouseRig.root.rotation.set(
      balanceZ * 0.35 - airCrouch * 0.52,
      heading,
      -wheelLean * 0.52
    );

    const squash = 1 - jumpCharge * 0.26 - airCrouch * 0.08;
    const stretch = 1 + jumpCharge * 0.16;
    this.mouseRig.bodyGroup.scale.set(stretch, squash, stretch);

    if (Math.abs(leftFootDrive) > 0.05 || Math.abs(rightFootDrive) > 0.05) {
      this.mouseRig.leftFoot.position.z = leftFootDrive * 0.17;
      this.mouseRig.leftFoot.position.y = 0.04 + Math.max(0, leftFootDrive) * 0.095;
      this.mouseRig.rightFoot.position.z = rightFootDrive * 0.17;
      this.mouseRig.rightFoot.position.y = 0.04 + Math.max(0, rightFootDrive) * 0.095;
    } else {
      const pedal = animTime * (1.0 + speed * 0.42);
      this.mouseRig.leftFoot.position.z = Math.sin(pedal) * 0.11;
      this.mouseRig.leftFoot.position.y = 0.04 + Math.max(0, Math.cos(pedal)) * 0.06;
      this.mouseRig.rightFoot.position.z = Math.sin(pedal + Math.PI) * 0.11;
      this.mouseRig.rightFoot.position.y = 0.04 + Math.max(0, Math.cos(pedal + Math.PI)) * 0.06;
    }

    this.mouseRig.leftArm.rotation.x = 0;
    this.mouseRig.rightArm.rotation.x = 0;
    this.mouseRig.leftArm.rotation.z = wheelLean * 0.48 + Math.sin(animTime * 1.4) * 0.06;
    this.mouseRig.rightArm.rotation.z = wheelLean * 0.48 - Math.sin(animTime * 1.4) * 0.06;

    const windLift = Math.min(0.85, 0.12 + speed * 0.045);
    this.mouseRig.scarfTails.rotation.x = windLift + Math.sin(animTime * (2.6 + speed * 0.2)) * 0.12;
    this.mouseRig.scarfTails.rotation.z = -wheelLean * 0.35 + Math.cos(animTime * 2.1) * 0.08;

    const danger = Math.abs(wheelLean);
    this.mouseRig.tail.rotation.y = Math.sin(animTime * (1.6 + danger * 3.5)) * (0.28 + danger * 0.35);
    this.mouseRig.leftEar.rotation.z = 0.22 + danger * 0.28;
    this.mouseRig.rightEar.rotation.z = -0.22 - danger * 0.28;
  }

  private pushHud(force: boolean): void {
    const now = performance.now();
    if (!force && now - this.lastHudPush < 48) return;
    this.lastHudPush = now;

    const zStart = this.currentLevel.spawnPos[2];
    const zGoal = this.currentLevel.goalPos[2];
    const zCurr = this.wheelPivot.position.z;
    const zSpan = zStart - zGoal;
    const progressPct =
      Math.abs(zSpan) > 0.01 ? Math.max(0, Math.min(100, ((zStart - zCurr) / zSpan) * 100)) : 0;

    const jumpCharge = this.physics?.jumpCharge ?? 0;
    let chargeRingX = 0;
    let chargeRingY = 0;
    let chargeRingVisible = false;

    if (this.phase === 'playing' && jumpCharge > 0.005 && this.mouseRig) {
      this.camRightVec.setFromMatrixColumn(this.camera.matrixWorld, 0).normalize();
      this.chargeAnchorWorld
        .copy(this.mouseRig.root.position)
        .addScaledVector(this.camRightVec, 0.92);
      this.chargeAnchorWorld.y += 0.58;
      this.chargeProjVec.copy(this.chargeAnchorWorld).project(this.camera);

      const w = this.container.clientWidth || window.innerWidth;
      const h = this.container.clientHeight || window.innerHeight;
      chargeRingX = (this.chargeProjVec.x * 0.5 + 0.5) * w;
      chargeRingY = (-this.chargeProjVec.y * 0.5 + 0.5) * h;
      chargeRingVisible = this.chargeProjVec.z < 1;
    }

    this.callbacks.onHudUpdate({
      levelIndex: this.currentLevelIdx,
      wheelId: this.currentWheel.id,
      phase: this.phase,
      speed: this.lastSpeed,
      maxSpeed: this.currentWheel.maxSpeed * this.tuning.maxSpeedScale,
      wheelLean: this.physics?.wheelLean ?? 0,
      balanceZ: this.physics?.balanceZ ?? 0,
      jumpCharge,
      isGrounded: this.physics?.isGrounded ?? true,
      isWallRiding: this.physics?.isWallRiding ?? false,
      wallSide: this.physics?.wallSide ?? 0,
      checkpointIndex: this.checkpointIndex,
      totalCheckpoints: this.currentLevel.checkpoints.length,
      collectedCount: this.collectedSet.size,
      totalCollectibles: this.currentLevel.collectibles.length,
      elapsedMs: this.elapsedMs,
      falls: this.falls,
      wipeoutMessage: this.wipeoutMessage,
      progressPct,
      cameraMode: this.cameraMode,
      chargeRingX,
      chargeRingY,
      chargeRingVisible,
      rendererBackend: this.rendererBackend,
      leftFootActive: this.keys.has('KeyQ') || Math.abs(this.lastLeftFootDrive) > 0.2,
      rightFootActive: this.keys.has('KeyE') || Math.abs(this.lastRightFootDrive) > 0.2,
      customMouseName: this.customMouseName,
      customWheelName: this.customWheelName,
      levelTheme: this.currentLevel.theme ?? 'sky_planks',
      wheelSwitchNonce: this.wheelSwitchNonce,
    });
  }

  public dispose(): void {
    this.disposed = true;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    window.removeEventListener('keydown', this.onKeyDownBound);
    window.removeEventListener('keyup', this.onKeyUpBound);
    window.removeEventListener('resize', this.onResizeBound);
    soundFX.stopRollSound();
    this.clearLevelScene();
    if (this.customMouseTemplate) {
      this.disposeObject3D(this.customMouseTemplate);
      this.customMouseTemplate = null;
    }
    if (this.customWheelTemplate) {
      this.disposeObject3D(this.customWheelTemplate);
      this.customWheelTemplate = null;
    }
    this.disposeObject3D(this.contactShadow);
    this.disposeObject3D(this.mouseFallShadow);
    this.particles.dispose();
    if (this.postProcessing) {
      try {
        this.postProcessing.dispose();
      } catch {
        // ignore
      }
      this.postProcessing = null;
    }
    if (this.envRT) {
      this.envRT.dispose();
      this.envRT = null;
    }
    if (this.pmrem) {
      this.pmrem.dispose();
      this.pmrem = null;
    }
    if (this.rendererInitialized) {
      try {
        this.renderer.dispose();
      } catch {
        // ignore
      }
    }
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
