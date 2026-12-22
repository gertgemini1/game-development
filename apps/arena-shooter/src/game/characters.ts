// @ts-nocheck — rigged character setup
import * as THREE from 'three';
import { clone as skClone } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { Assets } from './assets';

export type Headgear = 'none' | 'helmet' | 'beret' | 'hood' | 'visor' | 'mohawk';
export interface Hero { name: string; title: string; tint: string; accent: string; head: Headgear; pack: boolean; pads: boolean; model: 'soldier' | 'xbot' }
const h = (name: string, title: string, tint: string, accent: string, head: Headgear, pack: boolean, pads: boolean, model: 'soldier' | 'xbot' = 'soldier'): Hero => ({ name, title, tint, accent, head, pack, pads, model });
export const HEROES: Hero[] = [
  h('Kade', 'Rifleman', '#ffffff', '#fbbf24', 'none', false, false), h('Mara', 'Ranger', '#6b8a3a', '#a3e635', 'beret', true, false),
  h('Brock', 'Breacher', '#475569', '#f97316', 'helmet', true, true), h('Ines', 'Scout', '#a07848', '#fde68a', 'hood', false, false),
  h('Dax', 'Grenadier', '#4b5320', '#84cc16', 'helmet', true, false), h('Sable', 'Night Ops', '#1f2430', '#22d3ee', 'visor', false, true),
  h('Rook', 'Sapper', '#7c4a2a', '#fb923c', 'helmet', true, true), h('Vega', 'Pilot', '#1e3a8a', '#38bdf8', 'visor', false, false),
  h('Juno', 'Medic', '#e5e7eb', '#f43f5e', 'beret', true, false), h('Talon', 'Sniper', '#3f5a2b', '#fde047', 'hood', false, false),
  h('Ash', 'Survivor', '#57534e', '#fdba74', 'mohawk', true, false), h('Nova', 'Vanguard', '#8a6d12', '#fef08a', 'helmet', false, true),
  h('Grim', 'Reaper', '#111114', '#ef4444', 'hood', false, true), h('Frost', 'Arctic Ops', '#cfe3f0', '#7dd3fc', 'helmet', true, false),
  h('Ember', 'Pyro', '#7c2d12', '#ff7a1a', 'visor', true, true), h('Echo', 'Recon', '#334155', '#c084fc', 'beret', false, false),
  h('Titan-7', 'Exo Trooper', '#2b2e33', '#f97316', 'none', false, true, 'xbot'), h('Unit-K', 'Combat Android', '#9ca3af', '#22d3ee', 'none', false, false, 'xbot'),
  h('Wraith', 'Spectre', '#1a0b2e', '#e879f9', 'none', true, false, 'xbot'), h('Aurum', 'Golden Guard', '#b8860b', '#fde047', 'none', false, true, 'xbot'),
];

const bone = (root: THREE.Object3D, name: string) => root.getObjectByName(`mixamorig${name}`) ?? root.getObjectByName(`mixamorig:${name}`);
const unit = (b: THREE.Object3D) => 1 / b.getWorldScale(new THREE.Vector3()).x;
const G = new Map<string, THREE.BufferGeometry>();
const geo = (k: string, f: () => THREE.BufferGeometry) => { let g = G.get(k); if (!g) { g = f(); G.set(k, g); } return g; };
function add(parent: THREE.Object3D, g: THREE.BufferGeometry, m: THREE.Material, k: number, pos: number[], rot = [0, 0, 0], scale = [1, 1, 1]) {
  const mesh = new THREE.Mesh(g, m); mesh.position.set(pos[0] * k, pos[1] * k, pos[2] * k); mesh.rotation.set(rot[0], rot[1], rot[2]); mesh.scale.set(scale[0] * k, scale[1] * k, scale[2] * k); mesh.castShadow = true; parent.add(mesh); return mesh;
}

/** A rigged, animated, tinted character wearing the hero's kit. */
export async function makeCharacter(assets: Assets, hero: Hero) {
  const src = await assets.rig(hero.model === 'xbot' ? 'Xbot' : 'Soldier');
  const root = skClone(src.scene); root.updateMatrixWorld(true);
  const tint = new THREE.Color(hero.tint);
  root.traverse(o => {
    if (!o.isMesh) return; o.castShadow = true; o.frustumCulled = false;
    let m;
    if (hero.model === 'xbot') m = new THREE.MeshStandardMaterial({ color: tint, metalness: 0.75, roughness: 0.35 });
    else { m = o.material.clone(); if (hero.tint !== '#ffffff') m.color = tint.clone().lerp(new THREE.Color(1, 1, 1), 0.35); }
    o.material = m;
  });
  const head = bone(root, 'Head'), chest = bone(root, 'Spine2'), ls = bone(root, 'LeftShoulder'), rs = bone(root, 'RightShoulder');
  if (head && chest) {
    const gearMat = new THREE.MeshStandardMaterial({ color: tint.clone().lerp(new THREE.Color(0x3a3f2a), 0.35), roughness: 0.6, metalness: 0.2 });
    const accent = new THREE.MeshBasicMaterial({ color: new THREE.Color(hero.accent).multiplyScalar(2.2), toneMapped: false });
    const strap = new THREE.MeshStandardMaterial({ color: 0x2a2520, roughness: 0.85 });
    const box = geo('box', () => new THREE.BoxGeometry(1, 1, 1)), sph = geo('sph', () => new THREE.SphereGeometry(1, 16, 12)), dome = geo('dome', () => new THREE.SphereGeometry(1, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55));
    const kh = unit(head), kc = unit(chest);
    if (hero.head === 'helmet') add(head, dome, gearMat, kh, [0, 0.085, 0], [-0.1, 0, 0], [0.125, 0.13, 0.14]);
    if (hero.head === 'beret') add(head, sph, gearMat, kh, [0.02, 0.17, -0.01], [0, 0, -0.25], [0.11, 0.035, 0.12]);
    if (hero.head === 'hood') add(head, dome, gearMat, kh, [0, 0.07, -0.015], [-0.3, 0, 0], [0.135, 0.17, 0.15]);
    if (hero.head === 'visor') { add(head, dome, gearMat, kh, [0, 0.085, 0], [-0.1, 0, 0], [0.125, 0.13, 0.14]); add(head, box, accent, kh, [0, 0.075, 0.1], [0, 0, 0], [0.17, 0.035, 0.03]); }
    if (hero.head === 'mohawk') for (let i = 0; i < 5; i++) add(head, box, accent, kh, [0, 0.18 + Math.sin(i / 4 * Math.PI) * 0.02, 0.06 - i * 0.04], [0, 0, 0], [0.02, 0.07, 0.035]);
    if (hero.pack) { add(chest, box, gearMat, kc, [0, 0.05, -0.15], [0, 0, 0], [0.24, 0.28, 0.12]); add(chest, box, accent, kc, [0, 0.12, -0.215], [0, 0, 0], [0.14, 0.02, 0.01]); }
    if (hero.pads) for (const b of [ls, rs]) if (b) add(b, sph, gearMat, unit(b), [0, 0.12, 0], [0, 0, 0], [0.09, 0.05, 0.1]);
    add(chest, box, strap, kc, [0, 0.05, 0.095], [0, 0, 0.6], [0.04, 0.34, 0.02]);
  }
  const mixer = new THREE.AnimationMixer(root);
  const clip = (n: string) => src.animations.find(a => a.name.toLowerCase() === n);
  const idle = clip('idle') && mixer.clipAction(clip('idle')), run = clip('run') && mixer.clipAction(clip('run')), walk = clip('walk') && mixer.clipAction(clip('walk'));
  for (const a of [idle, run, walk]) if (a) { a.play(); a.setEffectiveWeight(0); }
  idle?.setEffectiveWeight(1);
  return { root, mixer, idle, run, walk, rightHand: bone(root, 'RightHand') };
}
