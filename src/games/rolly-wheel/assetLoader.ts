import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

const loader = new GLTFLoader();
const glbCache = new Map<string, Promise<THREE.Group>>();

function enableMeshShadows(root: THREE.Object3D): void {
  root.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
    }
  });
}

function deepCloneGroup(source: THREE.Group): THREE.Group {
  const cloned = source.clone(true);
  cloned.traverse((obj) => {
    if ((obj as THREE.Mesh).isMesh) {
      const mesh = obj as THREE.Mesh;
      if (Array.isArray(mesh.material)) {
        mesh.material = mesh.material.map((mat) => mat.clone());
      } else if (mesh.material) {
        mesh.material = mesh.material.clone();
      }
      mesh.castShadow = true;
      mesh.receiveShadow = true;
    }
  });
  return cloned;
}

/**
 * Loads a glTF / GLB asset by URL with in-flight and resolved scene caching.
 * Returns a freshly cloned THREE.Group with castShadow and receiveShadow enabled on all meshes.
 */
export async function loadGlbAsset(url: string): Promise<THREE.Group> {
  const base = import.meta.env.BASE_URL || '/';
  const normalizedBase = base.endsWith('/') ? base : `${base}/`;
  const resolvedUrl =
    url.startsWith('/') && !url.startsWith('//')
      ? `${normalizedBase}${url.slice(1)}`
      : url;

  let pending = glbCache.get(resolvedUrl);
  if (!pending) {
    pending = loader
      .loadAsync(resolvedUrl)
      .then((gltf) => {
        const scene = gltf.scene;
        enableMeshShadows(scene);
        scene.updateMatrixWorld(true);
        return scene;
      })
      .catch((err) => {
        glbCache.delete(resolvedUrl);
        throw err;
      });
    glbCache.set(resolvedUrl, pending);
  }
  const template = await pending;
  return deepCloneGroup(template);
}

/**
 * Loads a user-uploaded .glb / .gltf File via an object URL (always revoked in finally),
 * normalizes its scale so its largest bounding-box dimension equals targetExtent,
 * centers it on X/Z, and aligns either its bottom (alignBottom = true) or vertical
 * center (alignBottom = false) to y = 0.
 */
export async function loadCustomGlbFromFile(
  file: File,
  targetExtent: number,
  alignBottom = true,
): Promise<{ group: THREE.Group; name: string }> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const gltf = await loader.loadAsync(objectUrl);
    const rawRoot = gltf.scene;
    enableMeshShadows(rawRoot);
    rawRoot.updateMatrixWorld(true);

    const initialBox = new THREE.Box3().setFromObject(rawRoot);
    const size = new THREE.Vector3();
    initialBox.getSize(size);
    const maxDim = Math.max(size.x, size.y, size.z);

    if (Number.isFinite(maxDim) && maxDim > 1e-5) {
      const scale = targetExtent / maxDim;
      rawRoot.scale.multiplyScalar(scale);
      rawRoot.updateMatrixWorld(true);
    }

    const scaledBox = new THREE.Box3().setFromObject(rawRoot);
    const center = new THREE.Vector3();
    scaledBox.getCenter(center);

    rawRoot.position.x -= center.x;
    rawRoot.position.z -= center.z;
    rawRoot.position.y -= alignBottom ? scaledBox.min.y : center.y;
    rawRoot.updateMatrixWorld(true);

    const wrapper = new THREE.Group();
    wrapper.name = file.name.replace(/\.(glb|gltf)$/i, '') || 'custom-asset';
    wrapper.add(rawRoot);
    wrapper.updateMatrixWorld(true);

    return { group: wrapper, name: file.name };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Clears the cached GLB template scenes.
 */
export function clearAssetCache(): void {
  glbCache.clear();
}
