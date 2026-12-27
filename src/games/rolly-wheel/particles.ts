import * as THREE from 'three';

interface Particle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  gravity: number;
  rotSpeed: THREE.Vector3;
  active: boolean;
}

const POOL_SIZE = 90;

export class ParticleSystem {
  public readonly group = new THREE.Group();
  private particles: Particle[] = [];
  private sharedGeo: THREE.BoxGeometry;
  private sharedSphereGeo: THREE.SphereGeometry;

  constructor() {
    this.sharedGeo = new THREE.BoxGeometry(0.16, 0.16, 0.16);
    this.sharedSphereGeo = new THREE.SphereGeometry(0.13, 6, 6);

    for (let i = 0; i < POOL_SIZE; i++) {
      const mat = new THREE.MeshStandardMaterial({
        color: '#facc15',
        roughness: 0.7,
        metalness: 0.1,
      });
      const mesh = new THREE.Mesh(i % 2 === 0 ? this.sharedGeo : this.sharedSphereGeo, mat);
      mesh.visible = false;
      this.group.add(mesh);
      this.particles.push({
        mesh,
        vel: new THREE.Vector3(),
        life: 0,
        maxLife: 1,
        gravity: 16,
        rotSpeed: new THREE.Vector3(),
        active: false,
      });
    }
  }

  private spawnOne(
    pos: THREE.Vector3,
    vel: THREE.Vector3,
    color: string,
    maxLife: number,
    scale: number,
    gravity: number
  ): void {
    const p = this.particles.find((it) => !it.active);
    if (!p) return;
    p.active = true;
    p.life = maxLife;
    p.maxLife = maxLife;
    p.gravity = gravity;
    p.vel.copy(vel);
    p.rotSpeed.set(
      (Math.random() - 0.5) * 10,
      (Math.random() - 0.5) * 10,
      (Math.random() - 0.5) * 10
    );
    p.mesh.position.copy(pos);
    p.mesh.scale.setScalar(scale);
    (p.mesh.material as THREE.MeshStandardMaterial).color.set(color);
    (p.mesh.material as THREE.MeshStandardMaterial).emissive.set(color);
    (p.mesh.material as THREE.MeshStandardMaterial).emissiveIntensity = 0.25;
    p.mesh.visible = true;
  }

  public emitCrumbs(pos: THREE.Vector3, color: string, count = 3): void {
    for (let i = 0; i < count; i++) {
      this.spawnOne(
        pos,
        new THREE.Vector3(
          (Math.random() - 0.5) * 4.5,
          1.5 + Math.random() * 2.8,
          (Math.random() - 0.5) * 4.5
        ),
        color,
        0.45 + Math.random() * 0.25,
        0.6 + Math.random() * 0.5,
        14
      );
    }
  }

  public emitJumpPuff(pos: THREE.Vector3): void {
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      this.spawnOne(
        pos,
        new THREE.Vector3(Math.cos(a) * 3.8, 0.8 + Math.random() * 1.4, Math.sin(a) * 3.8),
        '#f8fafc',
        0.42 + Math.random() * 0.15,
        0.95,
        2.5
      );
    }
  }

  public emitSplash(pos: THREE.Vector3, color: string): void {
    for (let i = 0; i < 18; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 2.5 + Math.random() * 5;
      this.spawnOne(
        pos,
        new THREE.Vector3(Math.cos(a) * spd, 4 + Math.random() * 5.5, Math.sin(a) * spd),
        i % 3 === 0 ? '#e0f2fe' : color,
        0.7 + Math.random() * 0.35,
        1.1,
        18
      );
    }
  }

  public emitConfetti(pos: THREE.Vector3): void {
    const colors = ['#facc15', '#ef4444', '#22c55e', '#38bdf8', '#f472b6', '#fb923c'];
    for (let i = 0; i < 42; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 2.5 + Math.random() * 6.5;
      this.spawnOne(
        pos,
        new THREE.Vector3(Math.cos(a) * spd, 6 + Math.random() * 8, Math.sin(a) * spd),
        colors[i % colors.length],
        1.4 + Math.random() * 0.7,
        1.25,
        10
      );
    }
  }

  public update(dt: number): void {
    for (const p of this.particles) {
      if (!p.active) continue;
      p.life -= dt;
      if (p.life <= 0) {
        p.active = false;
        p.mesh.visible = false;
        continue;
      }
      p.vel.y -= p.gravity * dt;
      p.mesh.position.addScaledVector(p.vel, dt);
      p.mesh.rotation.x += p.rotSpeed.x * dt;
      p.mesh.rotation.y += p.rotSpeed.y * dt;
      p.mesh.rotation.z += p.rotSpeed.z * dt;
      const fade = Math.max(0.05, p.life / p.maxLife);
      p.mesh.scale.setScalar(fade);
    }
  }

  public clear(): void {
    for (const p of this.particles) {
      p.active = false;
      p.mesh.visible = false;
    }
  }

  public dispose(): void {
    this.sharedGeo.dispose();
    this.sharedSphereGeo.dispose();
    for (const p of this.particles) {
      (p.mesh.material as THREE.Material).dispose();
    }
  }
}
