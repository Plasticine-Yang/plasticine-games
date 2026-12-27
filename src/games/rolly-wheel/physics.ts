import RAPIER from '@dimforge/rapier3d-compat';
import * as THREE from 'three';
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
  tippedOver: boolean;
  fellInVoid: boolean;
  hitHazard: boolean;
}

export class RollyPhysicsWorld {
  private world: RAPIER.World;
  private body: RAPIER.RigidBody;
  private collider: RAPIER.Collider;
  private platformMap = new Map<number, PlatformDef>();
  private wheel: WheelSpec;
  private level: LevelDef;

  public heading = 0; // yaw in radians (0 faces -Z)
  public wheelSpinAngle = 0;
  public wheelLean = 0; // -1..1
  public balanceZ = 0; // -1..1
  public jumpCharge = 0;
  public isGrounded = false;
  public isWallRiding = false;
  public wallSide = 0;
  private coyoteTimer = 0;
  private wasGrounded = false;
  private wasJumpHeld = false;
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
    for (const p of level.platforms) {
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

  public resetTo(pos: [number, number, number], yaw: number): void {
    this.body.setTranslation({ x: pos[0], y: pos[1], z: pos[2] }, true);
    this.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.heading = yaw;
    this.wheelLean = 0;
    this.balanceZ = 0;
    this.jumpCharge = 0;
    this.isGrounded = false;
    this.isWallRiding = false;
    this.wallSide = 0;
    this.coyoteTimer = 0.16;
    this.wasJumpHeld = false;
    this.boostCooldown = 0;
  }

  public popUprightInPlace(): void {
    const t = this.body.translation();
    this.body.setTranslation({ x: t.x, y: t.y + 0.18, z: t.z }, true);
    this.body.setLinvel({ x: 0, y: 2.2, z: 0 }, true);
    this.wheelLean = 0;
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
  }

  public step(dt: number, input: ControlInput, tuning: PhysicsTuning): PhysicsStepResult {
    this.world.gravity = { x: 0, y: -22.5 * tuning.gravityScale, z: 0 };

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

    // 5. Steering
    const turnRate = this.wheel.turnRate * tuning.turnScale;
    const steerFactor = this.isGrounded || this.isWallRiding ? 1 : 0.65;
    this.heading -= input.steer * turnRate * steerFactor * dt;

    const nFwdX = -Math.sin(this.heading);
    const nFwdZ = -Math.cos(this.heading);
    const nRightX = Math.cos(this.heading);
    const nRightZ = -Math.sin(this.heading);

    // 6. Drive acceleration & lateral carving grip
    const maxSpeed = this.wheel.maxSpeed * tuning.maxSpeedScale * (this.isWallRiding ? 1.15 : 1);
    const driveAccel = this.wheel.driveTorque * tuning.driveScale;

    if (this.isGrounded || this.isWallRiding) {
      if (Math.abs(input.forward) > 0.01) {
        vFwd += input.forward * driveAccel * (this.isWallRiding ? 1.25 : 1) * dt;
      } else {
        vFwd *= Math.exp(-1.45 * tuning.frictionScale * dt);
      }
      const latGrip = this.wheel.lateralGrip * tuning.frictionScale;
      vRight *= Math.exp(-latGrip * dt);
    } else {
      vFwd += input.forward * driveAccel * 0.25 * dt;
      vRight += input.steer * 2.4 * dt;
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
      this.jumpCharge = Math.min(1, this.jumpCharge + dt * 1.55);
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

    this.body.setLinvel(
      { x: nFwdX * vFwd + nRightX * vRight, y: vy, z: nFwdZ * vFwd + nRightZ * vRight },
      true
    );

    this.world.timestep = dt;
    this.world.step();

    // 8. Authentic Rolling-Coin Lean & Gyroscopic Stability!
    const bSens = this.wheel.balanceSensitivity * tuning.balanceSensitivity;
    const speedNorm = Math.min(1.3, Math.abs(vFwd) / Math.max(7, this.wheel.maxSpeed));

    if (this.isGrounded && !this.isWallRiding) {
      // Steering kicks lean outward; counter-steering catches lean quickly
      const leanDrive = input.steer * (0.48 + speedNorm * 1.38) * bSens;
      this.wheelLean += leanDrive * dt;

      // Speed adds gentle gyro stability when not sharply over-steering
      const gyroRestore = Math.abs(input.steer) < 0.08 ? 2.15 + speedNorm * 0.8 : 0.45;
      this.wheelLean *= Math.exp(-gyroRestore * dt);

      // Gentle pitch kick on accel/brake
      this.balanceZ += -input.forward * 0.36 * bSens * dt;
      this.balanceZ *= Math.exp(-2.8 * dt);
    } else if (this.isWallRiding) {
      this.wheelLean *= Math.exp(-4.0 * dt);
      this.balanceZ *= Math.exp(-3.2 * dt);
    } else {
      // Airborne smooth centering
      this.wheelLean *= Math.exp(-1.5 * dt);
      this.balanceZ *= Math.exp(-1.5 * dt);
    }

    const fellInVoid = this.body.translation().y < this.level.killY;
    const tippedOver = this.isGrounded && !this.isWallRiding && Math.abs(this.wheelLean) >= 1.0;

    this.wheelSpinAngle += (vFwd / this.wheel.radius) * dt;

    const nt = this.body.translation();
    const nv = this.body.linvel();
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
      tippedOver,
      fellInVoid,
      hitHazard,
    };
  }

  public dispose(): void {
    this.world.free();
  }
}
