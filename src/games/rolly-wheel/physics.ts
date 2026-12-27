import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
import { evalPlatformPose } from './platformMotion';
import type { ControlInput, LevelDef, PhysicsTuning, PlatformDef, WheelSpec } from './types';

let rapierInitPromise: Promise<void> | null = null;

export function ensureRapierInit(): Promise<void> {
  if (!rapierInitPromise) {
    rapierInitPromise = RAPIER.init();
  }
  return rapierInitPromise;
}

export interface PhysicsStepResult {
  position: THREE.Vector3;
  velocity: THREE.Vector3;
  speed: number;
  heading: number;
  wheelSpinAngle: number;
  wheelLean: number; // -1..1 (tilt left/right)
  balanceZ: number; // -1..1 (pitch forward/back)
  jumpCharge: number;
  isGrounded: boolean;
  isWallRiding: boolean;
  wallSide: number;
  justJumped: boolean;
  justLanded: boolean;
  justWallAttached: boolean;
  justBoosted: boolean;
  justFootStep: boolean;
  leftFootDrive: number;
  rightFootDrive: number;
  tippedOver: boolean;
  fellInWater: boolean;
  fellInVoid: boolean;
  hitHazard: boolean;
  groundY: number;
  simTime: number;
}

interface MovingPlatformEntry {
  body: RAPIER.RigidBody;
  def: PlatformDef;
  prevPos: THREE.Vector3;
  currPos: THREE.Vector3;
  prevYaw: number;
  rotEuler: THREE.Euler;
  quat: THREE.Quaternion;
}

export class RollyPhysicsWorld {
  private world: RAPIER.World;
  private body: RAPIER.RigidBody;
  private collider: RAPIER.Collider;
  private platformMap = new Map<number, PlatformDef>();
  private movingPlatforms = new Map<number, MovingPlatformEntry>();
  private wheel: WheelSpec;
  private level: LevelDef;

  public simTime = 0;
  public heading = 0; // yaw in radians (0 faces -Z)
  public wheelSpinAngle = 0;
  public wheelLean = 0; // -1..1
  public balanceZ = 0; // -1..1
  public jumpCharge = 0;
  public isGrounded = false;
  public isWallRiding = false;
  public wallSide = 0;
  private leanVel = 0;
  private coyoteTimer = 0;
  private wasGrounded = false;
  private wasJumpHeld = false;
  private wasLeftFoot = false;
  private wasRightFoot = false;
  private lastFootUsed: 'left' | 'right' | null = null;
  private sprintPhase = 0;
  private boostCooldown = 0;

  private tempVec = new THREE.Vector3();
  private tempVel = new THREE.Vector3();

  constructor(level: LevelDef, wheel: WheelSpec) {
    this.level = level;
    this.wheel = wheel;
    this.heading = level.spawnYaw;

    this.world = new RAPIER.World({ x: 0, y: -22.5, z: 0 });

    const quat = new THREE.Quaternion();
    const euler = new THREE.Euler();
    const initPos = new THREE.Vector3();
    for (const p of level.platforms) {
      if (p.motion) {
        evalPlatformPose(p, 0, initPos, euler);
        quat.setFromEuler(euler);
        const kbDesc = RAPIER.RigidBodyDesc.kinematicPositionBased()
          .setTranslation(initPos.x, initPos.y, initPos.z)
          .setRotation({ x: quat.x, y: quat.y, z: quat.z, w: quat.w });
        const kb = this.world.createRigidBody(kbDesc);
        const colDesc = RAPIER.ColliderDesc.cuboid(p.size[0] / 2, p.size[1] / 2, p.size[2] / 2)
          .setFriction(0.68)
          .setRestitution(wheel.restitution);
        const col = this.world.createCollider(colDesc, kb);
        this.platformMap.set(col.handle, p);
        this.movingPlatforms.set(col.handle, {
          body: kb,
          def: p,
          prevPos: initPos.clone(),
          currPos: initPos.clone(),
          prevYaw: euler.y,
          rotEuler: euler.clone(),
          quat: quat.clone(),
        });
      } else {
        const desc = RAPIER.ColliderDesc.cuboid(p.size[0] / 2, p.size[1] / 2, p.size[2] / 2)
          .setTranslation(p.pos[0], p.pos[1], p.pos[2])
          .setFriction(0.68)
          .setRestitution(wheel.restitution);
        if (p.rot) {
          euler.set(p.rot[0], p.rot[1], p.rot[2], 'XYZ');
          quat.setFromEuler(euler);
          desc.setRotation({ x: quat.x, y: quat.y, z: quat.z, w: quat.w });
        }
        const col = this.world.createCollider(desc);
        this.platformMap.set(col.handle, p);
      }
    }

    const rbDesc = RAPIER.RigidBodyDesc.dynamic()
      .setTranslation(level.spawnPos[0], level.spawnPos[1], level.spawnPos[2])
      .setLinearDamping(0.22)
      .lockRotations()
      .setCcdEnabled(true);
    this.body = this.world.createRigidBody(rbDesc);

    const ballDesc = RAPIER.ColliderDesc.ball(wheel.radius)
      .setRestitution(wheel.restitution)
      .setFriction(0.15)
      .setDensity(1.5);
    this.collider = this.world.createCollider(ballDesc, this.body);
  }

  public snapSimTime(timeSec: number): void {
    this.simTime = timeSec;
    for (const entry of this.movingPlatforms.values()) {
      evalPlatformPose(entry.def, this.simTime, entry.currPos, entry.rotEuler);
      entry.prevPos.copy(entry.currPos);
      entry.prevYaw = entry.rotEuler.y;
      entry.quat.setFromEuler(entry.rotEuler);
      entry.body.setTranslation(
        { x: entry.currPos.x, y: entry.currPos.y, z: entry.currPos.z },
        true
      );
      entry.body.setRotation(
        { x: entry.quat.x, y: entry.quat.y, z: entry.quat.z, w: entry.quat.w },
        true
      );
    }
  }

  public resetTo(pos: [number, number, number], yaw: number): void {
    this.body.setTranslation({ x: pos[0], y: pos[1], z: pos[2] }, true);
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.heading = yaw;
    this.wheelLean = 0;
    this.leanVel = 0;
    this.balanceZ = 0;
    this.jumpCharge = 0;
    this.isGrounded = false;
    this.isWallRiding = false;
    this.wallSide = 0;
    this.coyoteTimer = 0.16;
    this.wasJumpHeld = false;
    this.wasLeftFoot = false;
    this.wasRightFoot = false;
    this.lastFootUsed = null;
    this.sprintPhase = 0;
    this.boostCooldown = 0;
  }

  public popUprightInPlace(): void {
    const t = this.body.translation();
    this.body.setTranslation({ x: t.x, y: t.y + 0.18, z: t.z }, true);
    this.body.setLinvel({ x: 0, y: 2.2, z: 0 }, true);
    this.wheelLean = 0;
    this.leanVel = 0;
    this.balanceZ = 0;
    this.jumpCharge = 0;
  }

  public setWheel(spec: WheelSpec): void {
    this.wheel = spec;
    const t = this.body.translation();
    this.world.removeCollider(this.collider, true);
    const ballDesc = RAPIER.ColliderDesc.ball(spec.radius)
      .setRestitution(spec.restitution)
      .setFriction(0.15)
      .setDensity(1.5);
    this.collider = this.world.createCollider(ballDesc, this.body);
    this.body.setTranslation({ x: t.x, y: t.y + 0.28, z: t.z }, true);
    this.wheelLean *= 0.3;
    this.leanVel *= 0.3;
  }

  public step(dt: number, input: ControlInput, tuning: PhysicsTuning): PhysicsStepResult {
    this.world.gravity = { x: 0, y: -22.5 * tuning.gravityScale, z: 0 };

    // 0. Advance kinematic moving platforms in lockstep with simTime
    this.simTime += dt;
    for (const entry of this.movingPlatforms.values()) {
      entry.prevPos.copy(entry.currPos);
      entry.prevYaw = entry.rotEuler.y;
      evalPlatformPose(entry.def, this.simTime, entry.currPos, entry.rotEuler);
      entry.quat.setFromEuler(entry.rotEuler);
      entry.body.setNextKinematicTranslation({
        x: entry.currPos.x,
        y: entry.currPos.y,
        z: entry.currPos.z,
      });
      entry.body.setNextKinematicRotation({
        x: entry.quat.x,
        y: entry.quat.y,
        z: entry.quat.z,
        w: entry.quat.w,
      });
    }

    const t = this.body.translation();
    const lv = this.body.linvel();
    this.boostCooldown = Math.max(0, this.boostCooldown - dt);

    // 1. Ground raycast
    const downRay = new RAPIER.Ray({ x: t.x, y: t.y, z: t.z }, { x: 0, y: -1, z: 0 });
    const groundHit = this.world.castRay(
      downRay,
      this.wheel.radius + 0.24,
      true,
      undefined,
      undefined,
      this.collider
    );
    const groundPlat = groundHit ? this.platformMap.get(groundHit.collider.handle) : undefined;
    const groundY = groundHit ? t.y - groundHit.timeOfImpact : t.y - this.wheel.radius;
    const ridingPlatform =
      groundHit && groundPlat?.kind !== 'wall_ride'
        ? this.movingPlatforms.get(groundHit.collider.handle)
        : undefined;
    this.wasGrounded = this.isGrounded;
    this.isGrounded = groundHit !== null && groundPlat?.kind !== 'wall_ride';
    const justLanded = this.isGrounded && !this.wasGrounded && lv.y < -3.5;

    if (this.isGrounded) {
      this.coyoteTimer = 0.16;
    } else {
      this.coyoteTimer = Math.max(0, this.coyoteTimer - dt);
    }

    // 2. Basis from heading yaw (0 faces -Z)
    const fwdX = -Math.sin(this.heading);
    const fwdZ = -Math.cos(this.heading);
    const rightX = Math.cos(this.heading);
    const rightZ = -Math.sin(this.heading);

    let vFwd = lv.x * fwdX + lv.z * fwdZ;
    let vRight = lv.x * rightX + lv.z * rightZ;
    let vy = lv.y;
    const horizSpeed = Math.hypot(lv.x, lv.z);

    // 3. Wall-ride detection
    const prevWall = this.isWallRiding;
    let wallSide = 0;
    let hitWallPlat: PlatformDef | undefined;

    if (horizSpeed >= 4.0) {
      const leftRay = new RAPIER.Ray({ x: t.x, y: t.y, z: t.z }, { x: -rightX, y: 0, z: -rightZ });
      const rightRay = new RAPIER.Ray({ x: t.x, y: t.y, z: t.z }, { x: rightX, y: 0, z: rightZ });
      const maxWallDist = this.wheel.radius + 0.65;
      const lHit = this.world.castRay(leftRay, maxWallDist, true, undefined, undefined, this.collider);
      const rHit = this.world.castRay(rightRay, maxWallDist, true, undefined, undefined, this.collider);
      const lPlat = lHit ? this.platformMap.get(lHit.collider.handle) : undefined;
      const rPlat = rHit ? this.platformMap.get(rHit.collider.handle) : undefined;

      if (rPlat?.kind === 'wall_ride') {
        wallSide = 1;
        hitWallPlat = rPlat;
      } else if (lPlat?.kind === 'wall_ride') {
        wallSide = -1;
        hitWallPlat = lPlat;
      }
    }

    this.isWallRiding = hitWallPlat !== undefined;
    this.wallSide = wallSide;
    const justWallAttached = this.isWallRiding && !prevWall;

    // 4. Hazard & Boost checks
    const hitHazard = groundPlat?.kind === 'hazard';
    let justBoosted = false;
    if (groundPlat?.kind === 'boost' && this.boostCooldown <= 0) {
      vFwd = Math.max(vFwd + 9.2, this.wheel.maxSpeed * tuning.maxSpeedScale * 1.16);
      this.boostCooldown = 0.4;
      justBoosted = true;
    }

    // 4.5 Q/E Bipedal Pedaling + Both Run (combined cleanly with WASD/Arrows)
    const leftPressed = input.leftFoot && !this.wasLeftFoot;
    const rightPressed = input.rightFoot && !this.wasRightFoot;
    const bothFeet = input.leftFoot && input.rightFoot;
    let footForward = 0;
    let footSteer = 0;
    let leftFootDrive = 0;
    let rightFootDrive = 0;
    let justFootStep = false;
    let cadenceBoost = 0;

    if (bothFeet) {
      footForward = 1.12;
      this.sprintPhase += dt * 15;
      leftFootDrive = Math.sin(this.sprintPhase);
      rightFootDrive = Math.sin(this.sprintPhase + Math.PI);
    } else if (input.leftFoot && !input.rightFoot) {
      footForward = 0.82;
      footSteer = 0.55;
      leftFootDrive = 1;
      if (leftPressed && this.lastFootUsed === 'right') {
        cadenceBoost = 1.7;
        justFootStep = true;
      }
      this.lastFootUsed = 'left';
    } else if (input.rightFoot && !input.leftFoot) {
      footForward = 0.82;
      footSteer = -0.55;
      rightFootDrive = 1;
      if (rightPressed && this.lastFootUsed === 'left') {
        cadenceBoost = 1.7;
        justFootStep = true;
      }
      this.lastFootUsed = 'right';
    }
    this.wasLeftFoot = input.leftFoot;
    this.wasRightFoot = input.rightFoot;

    const effectiveForward = bothFeet
      ? Math.max(-1, Math.min(1.12, input.forward + footForward))
      : Math.max(-1, Math.min(1, input.forward + footForward));
    const effectiveSteer = Math.max(-1, Math.min(1, input.steer + footSteer));

    // 5. Steering
    const turnRate = this.wheel.turnRate * tuning.turnScale;
    const steerFactor = this.isGrounded || this.isWallRiding ? 1 : 0.65;
    this.heading -= effectiveSteer * turnRate * steerFactor * dt;

    const nFwdX = -Math.sin(this.heading);
    const nFwdZ = -Math.cos(this.heading);
    const nRightX = Math.cos(this.heading);
    const nRightZ = -Math.sin(this.heading);

    // 6. Drive acceleration & lateral carving grip
    const maxSpeed = this.wheel.maxSpeed * tuning.maxSpeedScale * (this.isWallRiding ? 1.15 : 1);
    const driveAccel = this.wheel.driveTorque * tuning.driveScale;

    if (this.isGrounded || this.isWallRiding) {
      if (Math.abs(effectiveForward) > 0.01) {
        vFwd += effectiveForward * driveAccel * (this.isWallRiding ? 1.25 : 1) * dt;
      } else {
        vFwd *= Math.exp(-1.45 * tuning.frictionScale * dt);
      }
      if (cadenceBoost > 0) {
        vFwd += cadenceBoost;
      }
      const latGrip = this.wheel.lateralGrip * tuning.frictionScale;
      vRight *= Math.exp(-latGrip * dt);
    } else {
      vFwd += effectiveForward * driveAccel * 0.25 * dt;
      vRight += effectiveSteer * 2.4 * dt;
    }

    vFwd = Math.max(-maxSpeed * 0.55, Math.min(maxSpeed, vFwd));

    if (this.isWallRiding) {
      const grip = this.wheel.wallGrip * tuning.wallRideGrip;
      vy = Math.max(vy, -0.3 / Math.max(0.5, grip));
      if (vy < 0.8 && vFwd > 7.5) {
        vy += 12.2 * grip * dt;
      }
      vRight += wallSide * 3.8 * grip * dt;
    }

    // 7. Charge Jump & Wall Jump
    let justJumped = false;
    if (input.jumpHeld && (this.coyoteTimer > 0 || this.isWallRiding)) {
      this.jumpCharge = Math.min(1, this.jumpCharge + dt * 1.25);
    } else if (!input.jumpHeld && this.wasJumpHeld) {
      if (this.isWallRiding) {
        vy = 13.5 * this.wheel.jumpMultiplier * tuning.jumpScale;
        vRight = -this.wallSide * 8.0;
        this.isWallRiding = false;
        this.jumpCharge = 0;
        justJumped = true;
      } else if (this.coyoteTimer > 0) {
        const power = 0.48 + 0.52 * this.jumpCharge;
        vy = Math.max(vy, 0) + 14.5 * power * this.wheel.jumpMultiplier * tuning.jumpScale;
        this.coyoteTimer = 0;
        this.jumpCharge = 0;
        justJumped = true;
      }
    } else if (!input.jumpHeld) {
      this.jumpCharge = 0;
    }
    this.wasJumpHeld = input.jumpHeld;

    // Carry player smoothly with any moving platform they are standing on
    if (this.isGrounded && ridingPlatform) {
      const dx = ridingPlatform.currPos.x - ridingPlatform.prevPos.x;
      const dy = justJumped ? 0 : ridingPlatform.currPos.y - ridingPlatform.prevPos.y;
      const dz = ridingPlatform.currPos.z - ridingPlatform.prevPos.z;
      let nextX = t.x + dx;
      let nextZ = t.z + dz;
      const dYaw = ridingPlatform.rotEuler.y - ridingPlatform.prevYaw;
      if (Math.abs(dYaw) > 1e-6) {
        const relX = t.x - ridingPlatform.prevPos.x;
        const relZ = t.z - ridingPlatform.prevPos.z;
        const cosY = Math.cos(dYaw);
        const sinY = Math.sin(dYaw);
        nextX = ridingPlatform.currPos.x + relX * cosY + relZ * sinY;
        nextZ = ridingPlatform.currPos.z - relX * sinY + relZ * cosY;
      }
      this.body.setTranslation({ x: nextX, y: t.y + dy, z: nextZ }, true);
    }

    this.body.setLinvel(
      { x: nFwdX * vFwd + nRightX * vRight, y: vy, z: nFwdZ * vFwd + nRightZ * vRight },
      true
    );

    this.world.timestep = dt;
    this.world.step();

    // 8. Genuine Inverted-Pendulum + Gyroscopic Balance Physics!
    const bSens = this.wheel.balanceSensitivity * tuning.balanceSensitivity;
    const speedNorm = Math.min(1.3, Math.abs(vFwd) / Math.max(7, this.wheel.maxSpeed));
    const speedClamped = Math.min(1, speedNorm);

    if (this.isGrounded && !this.isWallRiding) {
      const absLean = Math.abs(this.wheelLean);
      const noSteer = Math.abs(effectiveSteer) < 0.08;
      const isCounterSteer = !noSteer && Math.sign(effectiveSteer) !== Math.sign(this.wheelLean);

      // Steering applies responsive tilt torque even at low speed / standstill
      const steerTorque = effectiveSteer * (2.6 + speedClamped * 1.55) * bSens;

      // Tiny energetic waddle sway during dual-foot Q+E sprint
      const waddleTorque = bothFeet ? Math.sin(this.sprintPhase) * 0.48 : 0;

      // Past the safe deadzone, gravity topples the wheel further in the lean direction
      let gravityTorque = 0;
      if (absLean >= 0.16) {
        gravityTorque =
          Math.sign(this.wheelLean) *
          Math.pow(absLean - 0.14, 1.15) *
          (2.25 + (1 - speedClamped) * 0.95) *
          bSens;
      }

      // Gentle self-centering inside the safe deadzone when cruising straight; rolling gyro resists tilt at speed
      const gyroRestore = noSteer
        ? absLean < 0.16
          ? -this.wheelLean * (6.0 + speedClamped * 2.5)
          : -this.wheelLean * speedClamped * 0.72
        : -this.wheelLean * speedClamped * 0.4;

      // Counter-steering opposite to lean gives a crisp, saveable rescue impulse
      const counterBonus = isCounterSteer
        ? effectiveSteer * 1.9 * (0.65 + speedClamped * 0.35)
        : 0;

      const angularAccel = steerTorque + waddleTorque + gravityTorque + gyroRestore + counterBonus;
      this.leanVel += angularAccel * dt;
      const damp = noSteer && absLean < 0.16 ? 5.6 : 1.75;
      this.leanVel *= Math.exp(-damp * dt);
      this.wheelLean += this.leanVel * dt;

      // Gentle pitch kick on accel/brake
      this.balanceZ += -effectiveForward * 0.36 * bSens * dt;
      this.balanceZ *= Math.exp(-2.8 * dt);
    } else if (this.isWallRiding) {
      this.leanVel *= Math.exp(-6.0 * dt);
      this.wheelLean *= Math.exp(-4.0 * dt);
      this.balanceZ *= Math.exp(-3.2 * dt);
    } else {
      // Airborne smooth centering
      this.leanVel *= Math.exp(-4.5 * dt);
      this.wheelLean *= Math.exp(-1.5 * dt);
      this.balanceZ *= Math.exp(-1.5 * dt);
    }

    const nt = this.body.translation();
    const nv = this.body.linvel();
    const fellInWater =
      this.level.waterY !== undefined &&
      !this.isGrounded &&
      nt.y - this.wheel.radius * 0.35 < this.level.waterY;
    const fellInVoid = nt.y < this.level.killY;
    const tippedOver = this.isGrounded && !this.isWallRiding && Math.abs(this.wheelLean) >= 1.0;

    this.wheelSpinAngle += (vFwd / this.wheel.radius) * dt;

    this.tempVec.set(nt.x, nt.y, nt.z);
    this.tempVel.set(nv.x, nv.y, nv.z);

    return {
      position: this.tempVec,
      velocity: this.tempVel,
      speed: Math.hypot(nv.x, nv.z),
      heading: this.heading,
      wheelSpinAngle: this.wheelSpinAngle,
      wheelLean: Math.max(-1, Math.min(1, this.wheelLean)),
      balanceZ: Math.max(-1, Math.min(1, this.balanceZ)),
      jumpCharge: this.jumpCharge,
      isGrounded: this.isGrounded,
      isWallRiding: this.isWallRiding,
      wallSide: this.wallSide,
      justJumped,
      justLanded,
      justWallAttached,
      justBoosted,
      justFootStep,
      leftFootDrive,
      rightFootDrive,
      tippedOver,
      fellInWater,
      fellInVoid,
      hitHazard,
      groundY,
      simTime: this.simTime,
    };
  }

  public dispose(): void {
    this.world.free();
  }
}
