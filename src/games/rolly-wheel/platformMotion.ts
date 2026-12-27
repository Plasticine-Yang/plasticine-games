import type * as THREE from 'three';
import type { PlatformDef } from './types';

export function evalPlatformPose(
  p: PlatformDef,
  timeSec: number,
  outPos: THREE.Vector3,
  outRot: THREE.Euler
): void {
  const rx = p.rot?.[0] ?? 0;
  const ry = p.rot?.[1] ?? 0;
  const rz = p.rot?.[2] ?? 0;
  outPos.set(p.pos[0], p.pos[1], p.pos[2]);
  outRot.set(rx, ry, rz, 'XYZ');

  const m = p.motion;
  if (!m) return;

  const phase = m.phase ?? 0;
  if (m.kind === 'slide') {
    const s = Math.sin(timeSec * m.speed + phase) * m.amplitude;
    outPos.x += m.axis[0] * s;
    outPos.y += m.axis[1] * s;
    outPos.z += m.axis[2] * s;
  } else if (m.kind === 'orbit') {
    const a = timeSec * m.speed + phase;
    outPos.x = m.center[0] + Math.sin(a) * m.radius;
    outPos.y = p.pos[1];
    outPos.z = m.center[2] + Math.cos(a) * m.radius;
    if (m.faceCenter !== false) {
      outRot.y = a + ry;
    }
  } else if (m.kind === 'bob') {
    outPos.y = p.pos[1] + Math.sin(timeSec * m.speed + phase) * m.amplitude;
  }
}
