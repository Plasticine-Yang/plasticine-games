import * as THREE from 'three';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/examples/jsm/postprocessing/GTAOPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { soundFX } from '../../shared/audio';
import { LEVELS, WHEEL_SPECS, WIPEOUT_MEMES } from './levels';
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

  private renderer: THREE.WebGLRenderer;
  private scene: THREE.Scene;
  private camera: THREE.PerspectiveCamera;
  private composer: EffectComposer;
  private composerRT: THREE.WebGLRenderTarget;
  private gtaoPass: GTAOPass;
  private bloomPass: UnrealBloomPass;
  private outputPass: OutputPass;

  private pmrem: THREE.PMREMGenerator;
  private envRT: THREE.WebGLRenderTarget | null = null;
  private hemiLight: THREE.HemisphereLight;
  private sunLight: THREE.DirectionalLight;
  private contactShadow: THREE.Mesh;
  private particles: ParticleSystem;

  private physics: RollyPhysicsWorld | null = null;
  private env: BuiltEnvironment | null = null;
  private wheelMesh: THREE.Group | null = null;
  private mouseRig: RollyMouseRig | null = null;

  private currentLevelIdx = 0;
  private currentLevel: LevelDef = LEVELS[0];
  private currentWheel: WheelSpec = WHEEL_SPECS.rolly_cheese;
  private phase: GamePhase = 'intro';
  private paused = false;
  private tuning: PhysicsTuning = { ...DEFAULT_TUNING };
  private cameraMode: CameraMode = 'standard';

  private keys = new Set<string>();
  private rafId: number | null = null;
  private lastTime = 0;
  private accumulator = 0;
  private elapsedMs = 0;
  private falls = 0;
  private checkpointIndex = -1;
  private collectedSet = new Set<number>();

  private wipeoutTimer = 0;
  private wipeoutDuration = 1.15;
  private wipeoutMessage = '';
  private tipDir = 1;
  private tipOrigin = new THREE.Vector3();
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

  private onKeyDownBound: (e: KeyboardEvent) => void;
  private onKeyUpBound: (e: KeyboardEvent) => void;
  private onResizeBound: () => void;

  constructor(container: HTMLElement, callbacks: RollyEngineCallbacks) {
    this.container = container;
    this.callbacks = callbacks;

    const w = container.clientWidth || window.innerWidth;
    const h = container.clientHeight || window.innerHeight;

    this.renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.setSize(w, h);
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.12;
    container.appendChild(this.renderer.domElement);

    this.scene = new THREE.Scene();
    this.pmrem = new THREE.PMREMGenerator(this.renderer);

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

    // Contact-occlusion shadow blob right beneath the wheel
    this.contactShadow = buildContactShadowMesh();
    this.scene.add(this.contactShadow);

    this.particles = new ParticleSystem();
    this.particles.group.userData.noAO = true;
    this.scene.add(this.particles.group);

    // Cinema post-processing stack: HDR MSAA -> RenderPass -> GTAO -> Bloom -> OutputPass
    this.composerRT = new THREE.WebGLRenderTarget(w, h, {
      type: THREE.HalfFloatType,
      samples: 4,
    });
    this.composer = new EffectComposer(this.renderer, this.composerRT);
    this.composer.addPass(new RenderPass(this.scene, this.camera));

    this.gtaoPass = new GTAOPass(this.scene, this.camera, w, h);
    this.gtaoPass.blendIntensity = 0.34;
    this.gtaoPass.updateGtaoMaterial({
      radius: 0.42,
      distanceExponent: 1.4,
      thickness: 1.0,
      scale: 1.0,
      samples: 12,
      distanceFallOff: 1.0,
    });
    this.gtaoPass.updatePdMaterial({
      lumaPhi: 10,
      depthPhi: 2,
      normalPhi: 3,
      radius: 4,
      rings: 2,
      samples: 12,
    });
    // Exclude sky dome, volumetric clouds, flames & transparent FX from GTAO depth/normal pass!
    const origOverride = this.gtaoPass.overrideVisibility.bind(this.gtaoPass);
    this.gtaoPass.overrideVisibility = () => {
      origOverride();
      this.scene.traverse((obj) => {
        if (obj.userData.noAO === true) {
          obj.visible = false;
        }
      });
    };
    this.composer.addPass(this.gtaoPass);

    this.bloomPass = new UnrealBloomPass(new THREE.Vector2(w, h), 0.14, 0.45, 0.94);
    this.composer.addPass(this.bloomPass);

    this.outputPass = new OutputPass();
    this.composer.addPass(this.outputPass);

    this.onKeyDownBound = this.handleKeyDown.bind(this);
    this.onKeyUpBound = this.handleKeyUp.bind(this);
    this.onResizeBound = this.handleResize.bind(this);

    window.addEventListener('keydown', this.onKeyDownBound);
    window.addEventListener('keyup', this.onKeyUpBound);
    window.addEventListener('resize', this.onResizeBound);
  }

  public async init(startLevel = 0): Promise<void> {
    await ensureRapierInit();
    if (this.disposed) return;
    this.loadLevel(startLevel, true);
    this.lastTime = performance.now();
    this.loop(this.lastTime);
  }

  private bakeSkyIBL(level: LevelDef): void {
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
    this.sunLight.color.set(this.currentLevel.sunColor);
    this.sunLight.intensity = this.currentLevel.sunIntensity;

    this.env = buildEnvironmentGroup(this.currentLevel);
    this.scene.add(this.env.group);

    this.wheelMesh = buildWheelMesh(this.currentWheel);
    this.wheelMesh.position.set(...this.currentLevel.spawnPos);
    this.scene.add(this.wheelMesh);

    this.mouseRig = buildRollyMouseMesh(safeIdx === 4);
    this.scene.add(this.mouseRig.root);

    this.physics = new RollyPhysicsWorld(this.currentLevel, this.currentWheel);
    this.particles.clear();
    this.collectedSet.clear();

    this.checkpointIndex = -1;
    this.elapsedMs = 0;
    this.falls = 0;
    this.lastSpeed = 0;
    this.plankDistAccum = 0;
    this.wipeoutTimer = 0;
    this.wipeoutMessage = '';
    this.phase = showIntro ? 'intro' : 'playing';

    const [sx, sy, sz] = this.currentLevel.spawnPos;
    this.lastWheelPos.set(sx, sy, sz);
    this.updateSunTarget(sx, sy, sz);
    this.updateContactShadow(sx, sy, sz, true, 0);
    this.camPos.set(sx + 0.6, sy + 3.4, sz + 6.2);
    this.camLook.set(sx, sy + 0.9, sz - 3.6);
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camLook);

    this.updateMousePlacement(new THREE.Vector3(sx, sy, sz), 0, 0, 0, 0, 0, true, 0);
    this.pushHud(true);
  }

  public setWheel(wheelId: WheelId): void {
    const spec = WHEEL_SPECS[wheelId];
    if (!spec || spec.id === this.currentWheel.id) return;
    this.currentWheel = spec;

    const prevPos = this.wheelMesh
      ? this.wheelMesh.position.clone()
      : new THREE.Vector3(...this.currentLevel.spawnPos);
    if (this.wheelMesh) {
      this.scene.remove(this.wheelMesh);
      this.disposeObject3D(this.wheelMesh);
    }
    this.wheelMesh = buildWheelMesh(spec);
    this.wheelMesh.position.copy(prevPos);
    this.scene.add(this.wheelMesh);

    this.physics?.setWheel(spec);
    this.pushHud(true);
  }

  public startPlaying(): void {
    soundFX.unlock();
    if (this.phase === 'intro') {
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
    this.wipeoutTimer = 0;
    this.wipeoutMessage = '';
    this.phase = 'playing';
    this.pushHud(true);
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
    // Low ~27° golden-hour sun angle casts dramatic long diagonal shadows!
    this.sunLight.position.set(x + 26, y + 15.5, z + 13);
    this.sunLight.target.position.set(x, y, z);
    this.sunLight.target.updateMatrixWorld();
  }

  private updateContactShadow(x: number, y: number, z: number, grounded: boolean, lean: number): void {
    this.contactShadow.visible = grounded;
    if (!grounded) return;
    this.contactShadow.position.set(x, y - this.currentWheel.radius + 0.025, z);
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
    if (this.wheelMesh) {
      this.scene.remove(this.wheelMesh);
      this.disposeObject3D(this.wheelMesh);
      this.wheelMesh = null;
    }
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

    if (this.phase === 'intro' && (code === 'Space' || code === 'Enter' || code === 'KeyW')) {
      this.startPlaying();
    }
    if (
      code === 'KeyR' &&
      (this.phase === 'playing' || this.phase === 'tipped_over' || this.phase === 'fell_off')
    ) {
      this.respawnAtCheckpoint();
    }
    if (code === 'KeyC') {
      this.cycleCamera();
    }
  }

  private handleKeyUp(e: KeyboardEvent): void {
    this.keys.delete(e.code);
  }

  private handleResize(): void {
    const w = this.container.clientWidth || window.innerWidth;
    const h = this.container.clientHeight || window.innerHeight;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.composer.setSize(w, h);
    this.gtaoPass.setSize(w, h);
  }

  private readInput(): ControlInput {
    const forward =
      (this.keys.has('KeyW') || this.keys.has('ArrowUp') ? 1 : 0) -
      (this.keys.has('KeyS') || this.keys.has('ArrowDown') ? 1 : 0);
    const steer =
      (this.keys.has('KeyD') || this.keys.has('ArrowRight') ? 1 : 0) -
      (this.keys.has('KeyA') || this.keys.has('ArrowLeft') ? 1 : 0);
    const jumpHeld = this.keys.has('Space');
    return { forward, steer, jumpHeld };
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

    this.composer.render();

    if (now - this.lastHudPush >= 50) {
      this.pushHud(false);
    }
  }

  private fixedUpdate(dt: number): void {
    if (!this.physics || !this.wheelMesh || !this.mouseRig) return;

    if (this.phase === 'intro' || this.phase === 'level_clear' || this.phase === 'all_clear') {
      soundFX.stopRollSound();
      const pos = this.wheelMesh.position;
      this.updateSunTarget(pos.x, pos.y, pos.z);
      this.updateContactShadow(pos.x, pos.y, pos.z, true, 0);
      this.updateMousePlacement(
        pos,
        this.physics.heading,
        0,
        0,
        0,
        0,
        true,
        performance.now() * 0.0022
      );
      const sway = Math.sin(performance.now() * 0.0005) * 0.28;
      const dist = this.phase === 'intro' ? 5.9 : 7.8;
      this.targetCamPos.set(pos.x + Math.sin(sway) * dist, pos.y + 3.0, pos.z + Math.cos(sway) * dist);
      this.targetCamLook.set(pos.x, pos.y + 0.95, pos.z - 2.6);
      this.camPos.lerp(this.targetCamPos, 0.07);
      this.camLook.lerp(this.targetCamLook, 0.09);
      this.camera.position.copy(this.camPos);
      this.camera.lookAt(this.camLook);
      return;
    }

    if (this.phase === 'tipped_over') {
      soundFX.stopRollSound();
      this.wipeoutTimer -= dt;
      const p = 1 - Math.max(0, this.wipeoutTimer / this.wipeoutDuration);
      const ease = 1 - Math.pow(1 - Math.min(1, p * 2.2), 3);

      this.wheelMesh.position.set(
        this.tipOrigin.x,
        this.tipOrigin.y - (this.currentWheel.radius - this.currentWheel.thickness * 0.5) * ease,
        this.tipOrigin.z
      );
      this.wheelMesh.rotation.order = 'YXZ';
      this.wheelMesh.rotation.set(
        -this.physics.wheelSpinAngle,
        this.physics.heading,
        -this.tipDir * (Math.PI / 2) * ease
      );
      this.updateContactShadow(this.tipOrigin.x, this.tipOrigin.y, this.tipOrigin.z, true, 1.0);

      const fwdX = -Math.sin(this.physics.heading);
      const fwdZ = -Math.cos(this.physics.heading);
      const rightX = Math.cos(this.physics.heading);
      const rightZ = -Math.sin(this.physics.heading);
      this.mouseRig.root.position.set(
        this.tipOrigin.x + rightX * this.tipDir * 1.12 * ease + fwdX * 0.25 * ease,
        this.tipOrigin.y - (this.currentWheel.radius - 0.14) * ease,
        this.tipOrigin.z + rightZ * this.tipDir * 1.12 * ease + fwdZ * 0.25 * ease
      );
      this.mouseRig.root.rotation.order = 'YXZ';
      this.mouseRig.root.rotation.set(0.55 * ease, this.physics.heading, -this.tipDir * 1.18 * ease);

      if (this.wipeoutTimer <= 0) {
        this.physics.popUprightInPlace();
        this.wipeoutMessage = '';
        this.phase = 'playing';
        this.pushHud(true);
      }
      return;
    }

    if (this.phase === 'fell_off') {
      soundFX.stopRollSound();
      this.contactShadow.visible = false;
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

    this.wheelMesh.position.copy(res.position);
    this.wheelMesh.rotation.order = 'YXZ';
    const leanAngle = res.isWallRiding ? res.wallSide * 0.5 : -res.wheelLean * 0.85;
    this.wheelMesh.rotation.set(-res.wheelSpinAngle, res.heading, leanAngle);

    this.updateSunTarget(res.position.x, res.position.y, res.position.z);
    this.updateContactShadow(
      res.position.x,
      res.position.y,
      res.position.z,
      res.isGrounded && !res.isWallRiding,
      res.wheelLean
    );

    this.updateMousePlacement(
      res.position,
      res.heading,
      res.wheelLean,
      res.balanceZ,
      res.jumpCharge,
      res.speed,
      res.isGrounded || res.isWallRiding,
      this.elapsedMs * 0.0085
    );

    // Studio foley audio
    soundFX.updateRollSound(res.speed, res.isGrounded, res.isWallRiding);
    soundFX.updateChargeSound(res.jumpCharge);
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
      this.tipOrigin.copy(res.position);
      this.wipeoutTimer = this.wipeoutDuration;
      this.wipeoutMessage = WIPEOUT_MEMES[Math.floor(Math.random() * WIPEOUT_MEMES.length)];
      this.phase = 'tipped_over';
      soundFX.stopRollSound();
      soundFX.playTipOver();
      this.particles.emitCrumbs(res.position, this.currentWheel.crumbColor, 10);
      this.pushHud(true);
      return;
    }

    // Fell off sky deck / hit hazard
    if (res.fellInVoid || res.hitHazard) {
      this.falls += 1;
      this.callbacks.onFall();
      this.wipeoutTimer = 1.1;
      this.wipeoutMessage = res.fellInVoid
        ? '掉进云海啦 ☁️'
        : WIPEOUT_MEMES[Math.floor(Math.random() * WIPEOUT_MEMES.length)];
      this.phase = 'fell_off';
      soundFX.stopRollSound();
      if (res.fellInVoid) {
        soundFX.playSplash();
      } else {
        soundFX.playTipOver();
      }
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

    const pedal = animTime * (1.0 + speed * 0.42);
    this.mouseRig.leftFoot.position.z = Math.sin(pedal) * 0.11;
    this.mouseRig.leftFoot.position.y = 0.04 + Math.max(0, Math.cos(pedal)) * 0.06;
    this.mouseRig.rightFoot.position.z = Math.sin(pedal + Math.PI) * 0.11;
    this.mouseRig.rightFoot.position.y = 0.04 + Math.max(0, Math.cos(pedal + Math.PI)) * 0.06;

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
    const zCurr = this.wheelMesh?.position.z ?? zStart;
    const progressPct = Math.max(0, Math.min(100, ((zStart - zCurr) / (zStart - zGoal)) * 100));

    this.callbacks.onHudUpdate({
      levelIndex: this.currentLevelIdx,
      wheelId: this.currentWheel.id,
      phase: this.phase,
      speed: this.lastSpeed,
      maxSpeed: this.currentWheel.maxSpeed * this.tuning.maxSpeedScale,
      wheelLean: this.physics?.wheelLean ?? 0,
      balanceZ: this.physics?.balanceZ ?? 0,
      jumpCharge: this.physics?.jumpCharge ?? 0,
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
    this.disposeObject3D(this.contactShadow);
    this.particles.dispose();
    this.gtaoPass.dispose();
    this.bloomPass.dispose();
    this.outputPass.dispose();
    this.composer.dispose();
    this.composerRT.dispose();
    if (this.envRT) {
      this.envRT.dispose();
      this.envRT = null;
    }
    this.pmrem.dispose();
    this.renderer.dispose();
    if (this.renderer.domElement.parentNode === this.container) {
      this.container.removeChild(this.renderer.domElement);
    }
  }
}
