// @ts-nocheck — three.js scene plumbing
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';

/** A model flattened into parts with transforms baked in, so it can be instanced or cloned cheaply. */
export interface ModelParts { parts: { geo: THREE.BufferGeometry; mat: THREE.Material }[]; box: THREE.Box3; size: THREE.Vector3 }

export class Assets {
  mgr = new THREE.LoadingManager(); gltf = new GLTFLoader(this.mgr); tl = new THREE.TextureLoader(this.mgr);
  tex = new Map<string, Promise<THREE.Texture>>(); mats = new Map<string, Promise<THREE.MeshStandardMaterial>>();
  models = new Map<string, Promise<ModelParts>>(); rigs = new Map<string, Promise<any>>();
  constructor(public aniso = 8) {}

  texture(name: string, color = false) {
    const key = name + color; let p = this.tex.get(key);
    if (!p) {
      p = this.tl.loadAsync(`/assets/tex/${name}.jpg`).then(t => { t.wrapS = t.wrapT = THREE.RepeatWrapping; t.anisotropy = this.aniso; if (color) t.colorSpace = THREE.SRGBColorSpace; return t; });
      this.tex.set(key, p);
    }
    return p;
  }
  /** PBR material from a Poly Haven texture set. UVs are in metres / tile. */
  material(name: string, opts: { color?: number; metal?: number; normal?: number; rough?: number } = {}) {
    const key = name + JSON.stringify(opts); let p = this.mats.get(key);
    if (!p) {
      p = Promise.all([this.texture(`${name}_diff`, true), this.texture(`${name}_nor`), this.texture(`${name}_rough`)]).then(([map, normalMap, roughnessMap]) =>
        new THREE.MeshStandardMaterial({ map, normalMap, roughnessMap, color: opts.color ?? 0xffffff, metalness: opts.metal ?? 0, roughness: opts.rough ?? 1, normalScale: new THREE.Vector2(opts.normal ?? 1, opts.normal ?? 1) }));
      this.mats.set(key, p);
    }
    return p;
  }
  model(id: string): Promise<ModelParts> {
    let p = this.models.get(id);
    if (!p) {
      p = this.gltf.loadAsync(`/assets/models/${id}/${id}.gltf`).then(g => {
        g.scene.updateMatrixWorld(true); const parts = []; const box = new THREE.Box3();
        g.scene.traverse(o => {
          if (!o.isMesh) return;
          const geo = o.geometry.clone().applyMatrix4(o.matrixWorld); geo.computeBoundingBox(); box.union(geo.boundingBox);
          const mat = o.material; if (mat.map) mat.map.anisotropy = this.aniso;
          parts.push({ geo, mat });
        });
        // Ground it and centre it on x/z
        const c = box.getCenter(new THREE.Vector3()); const shift = new THREE.Matrix4().makeTranslation(-c.x, -box.min.y, -c.z);
        for (const pt of parts) pt.geo.applyMatrix4(shift);
        box.applyMatrix4(shift);
        return { parts, box, size: box.getSize(new THREE.Vector3()) };
      });
      this.models.set(id, p);
    }
    return p;
  }
  /** A standalone mesh group of a model (for pickups and viewmodels). */
  async group(id: string, castShadow = true) {
    const m = await this.model(id); const g = new THREE.Group();
    for (const p of m.parts) { const mesh = new THREE.Mesh(p.geo, p.mat); mesh.castShadow = castShadow; mesh.receiveShadow = true; g.add(mesh); }
    g.userData.size = m.size; return g;
  }
  rig(file: 'Soldier' | 'Xbot') {
    let p = this.rigs.get(file);
    if (!p) { p = this.gltf.loadAsync(`/assets/models/${file}.glb`); this.rigs.set(file, p); }
    return p;
  }
}

/** Fills an InstancedMesh per part of a model. Each placement: position, yaw, uniform scale. */
export function instanceModel(m: ModelParts, list: { x: number; y: number; z: number; r: number; s: number; sy?: number; tilt?: number }[], shadow = true) {
  const out: THREE.InstancedMesh[] = []; const o = new THREE.Object3D();
  for (const p of m.parts) {
    const im = new THREE.InstancedMesh(p.geo, p.mat, list.length);
    list.forEach((l, i) => { o.position.set(l.x, l.y, l.z); o.rotation.set(l.tilt ?? 0, l.r, 0); o.scale.set(l.s, l.sy ?? l.s, l.s); o.updateMatrix(); im.setMatrixAt(i, o.matrix); });
    im.castShadow = shadow; im.receiveShadow = true; im.computeBoundingSphere(); out.push(im);
  }
  return out;
}
