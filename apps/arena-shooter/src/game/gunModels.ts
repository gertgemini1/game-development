// @ts-nocheck — weapon model assembly
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Assets } from './assets';
import type { Finish, ModelSpec, Weapon } from './weapons';

/** Shared PBR materials for gun finishes. Built once per Assets. */
async function finishes(assets: Assets) {
  if (assets._fin) return assets._fin;
  assets._fin = (async () => {
    const rep = (t: THREE.Texture, n: number) => { const c = t.clone(); c.repeat.set(n, n); c.needsUpdate = true; return c; };
    const [nor, rough, wood, woodN, rust, rustN] = await Promise.all([
      assets.texture('metal_plate_nor'), assets.texture('metal_plate_rough'), assets.texture('wood_planks_diff', true), assets.texture('wood_planks_nor'), assets.texture('rusty_metal_04_diff', true), assets.texture('rusty_metal_04_nor'),
    ]);
    const n = rep(nor, 9), r = rep(rough, 9);
    const M = (color: number, metalness: number, roughness: number, extra = {}) => new THREE.MeshPhysicalMaterial({ color, metalness, roughness, normalMap: n, normalScale: new THREE.Vector2(0.35, 0.35), roughnessMap: r, ...extra });
    const out: Record<Finish | 'dark' | 'lens' | 'rubber', THREE.Material> = {
      black: M(0x1d1e21, 0.55, 0.55), tan: M(0x9c8660, 0.05, 0.8), olive: M(0x4d5535, 0.05, 0.8), gunmetal: M(0x3c4148, 0.9, 0.38),
      chrome: M(0xdfe3e8, 1, 0.12), white: M(0xe4e6e8, 0.05, 0.45, { clearcoat: 0.6 }), gold: M(0xd4a628, 1, 0.22), carbon: M(0x141518, 0.35, 0.3, { clearcoat: 1, clearcoatRoughness: 0.15 }),
      rust: new THREE.MeshStandardMaterial({ map: rep(rust, 3), normalMap: rep(rustN, 3), metalness: 0.6, roughness: 0.8 }),
      wood: new THREE.MeshPhysicalMaterial({ map: rep(wood, 2), normalMap: rep(woodN, 2), color: 0x9a6a44, roughness: 0.45, clearcoat: 0.5, clearcoatRoughness: 0.4 }),
      dark: M(0x0b0b0c, 0.4, 0.7), rubber: new THREE.MeshStandardMaterial({ color: 0x151515, roughness: 0.95 }),
      lens: new THREE.MeshPhysicalMaterial({ color: 0x0a1a2a, metalness: 0.2, roughness: 0.05, clearcoat: 1, emissive: 0x0b3a5a, emissiveIntensity: 0.4 }),
    };
    return out;
  })();
  return assets._fin;
}

/** Side profile (u forward, v up) extruded to a width, bevelled, oriented so +u points down -Z. */
function profile(pts: number[][], width: number, bevel = 0.004) {
  const s = new THREE.Shape(pts.map(([u, v]) => new THREE.Vector2(u, v)));
  const g = new THREE.ExtrudeGeometry(s, { depth: Math.max(0.002, width - bevel * 2), bevelEnabled: true, bevelThickness: bevel, bevelSize: bevel, bevelSegments: 2, curveSegments: 10 });
  g.translate(0, 0, -(width - bevel * 2) / 2); g.rotateY(Math.PI / 2); return g;
}
/** Cylinder along the barrel axis, starting at u0, length len, at height v. */
const tube = (r: number, len: number, u0: number, v: number, seg = 20, r2 = r, x = 0) => new THREE.CylinderGeometry(r2, r, len, seg).rotateX(-Math.PI / 2).translate(x, v, -(u0 + len / 2));
const blk = (w: number, h: number, l: number, u: number, v: number, x = 0) => new THREE.BoxGeometry(w, h, l).translate(x, v, -u);

export async function buildGun(assets: Assets, w: Weapon) {
  const s = w.model; const F = await finishes(assets);
  const glowMat = s.glow ? new THREE.MeshBasicMaterial({ color: new THREE.Color(s.glow).multiplyScalar(2.4), toneMapped: false }) : null;
  const group = new THREE.Group();
  if (s.real) return buildReal(assets, s, group);
  const parts: Record<string, THREE.BufferGeometry[]> = {};
  const put = (mat: string, g: THREE.BufferGeometry) => { (parts[mat] ??= []).push(g); };
  const main = s.finish, acc = s.accent ?? s.finish;
  const L = s.len, h = s.h, wd = s.w, [bl, br] = s.barrel; const pistol = w.cls === 'Pistol';
  const rear = s.bullpup ? -0.62 * L : -0.4 * L, front = s.bullpup ? 0.38 * L : 0.6 * L; const bv = h * 0.22;
  // Receiver silhouette
  put(main, profile([[rear, -0.25 * h], [rear, 0.32 * h], [rear + 0.04 * L, 0.5 * h], [front - 0.04 * L, 0.5 * h], [front, 0.38 * h], [front, -0.12 * h], [front - 0.25 * L, -0.12 * h], [front - 0.3 * L, -0.42 * h], [rear + 0.32 * L, -0.42 * h], [rear + 0.26 * L, -0.25 * h]], wd));
  // Upper rail, ejection port, bolt handle, pins
  const railN = Math.floor((front - rear) * 0.7 / 0.012);
  if (!pistol || s.optic) for (let k = 0; k < railN; k += 2) put('black', blk(wd * 0.7, 0.008, 0.007, rear + 0.1 * L + k * 0.012, h * 0.5 + 0.004));
  put('dark', blk(0.004, h * 0.22, 0.06 * L + 0.03, rear + 0.55 * (front - rear), h * 0.18, wd / 2 + 0.001));
  put('chrome', new THREE.SphereGeometry(0.009, 10, 8).translate(wd / 2 + 0.012, h * 0.2, -(rear + 0.45 * (front - rear))));
  for (const u of [rear + 0.3 * (front - rear), rear + 0.7 * (front - rear)]) put('chrome', new THREE.CylinderGeometry(0.004, 0.004, wd + 0.004, 8).rotateZ(Math.PI / 2).translate(0, -h * 0.05, -u));
  // Grip and trigger guard (behind the magazine on bullpups)
  const gu = s.bullpup ? 0.12 * L : pistol ? -0.05 * L : 0; const gl = pistol ? h * 1.15 : h * 0.95;
  put(pistol ? main : 'rubber', profile([[gu - 0.035, -0.3 * h], [gu + 0.02, -0.3 * h], [gu - 0.02, -0.3 * h - gl], [gu - 0.075, -0.3 * h - gl * 0.96], [gu - 0.05, -0.3 * h]], wd * 0.85, 0.006));
  put(acc, new THREE.TorusGeometry(0.026, 0.004, 6, 16, Math.PI).rotateY(Math.PI / 2).rotateX(Math.PI).translate(0, -0.3 * h, -(gu + 0.045)));
  put('dark', blk(0.004, 0.022, 0.006, gu + 0.04, -0.3 * h - 0.01));
  // Barrel(s)
  const bu = front; const nB = s.barrels ?? 1;
  if (s.tube) {
    put(main, tube(s.tube, bl, bu - 0.15, bv, 24)); put('dark', tube(s.tube * 0.82, 0.02, bu + bl - 0.019, bv, 24));
    put(acc, tube(s.tube * 1.15, 0.05, bu + bl * 0.15, bv, 24)); put(acc, tube(s.tube * 1.15, 0.05, bu + bl * 0.75, bv, 24));
    put(main, tube(s.tube * 1.4, 0.14, rear - 0.12, bv, 24, s.tube));
  } else if (nB === 6 || nB === 4) {
    const rr = br * (nB === 6 ? 2.8 : 3.4);
    for (let k = 0; k < nB; k++) { const a = (k / nB) * Math.PI * 2; put(nB === 4 ? 'dark' : main, tube(br, bl, bu, bv + Math.sin(a) * rr, 14, br, Math.cos(a) * rr)); }
    for (const t of [0.1, 0.5, 0.92]) put(acc, tube(rr + br * 1.6, 0.025, bu + bl * t, bv, 28));
    put(acc, tube(rr * 0.5, bl, bu, bv, 12));
  } else if (nB === 2) { for (const x of [-br * 1.05, br * 1.05]) put(main, tube(br, bl, bu, bv, 18, br, x)); put(acc, blk(br * 4.2, br * 0.8, bl * 0.9, bu + bl * 0.45, bv - br * 1.1)); }
  else {
    put(main === 'wood' ? 'gunmetal' : main === 'tan' || main === 'olive' || main === 'white' ? 'black' : main, tube(br, bl, bu, bv, 18));
    if (bl > 0.05) put('dark', tube(br * 0.55, 0.004, bu + bl, bv, 12));
  }
  // Handguard / shroud
  const sl = Math.max(0.06, bl * 0.62);
  if (s.shroud === 'tube') put(acc, tube(br * 2.4, sl, bu, bv, 22));
  if (s.shroud === 'vent') { put(acc, tube(br * 2.5, sl, bu, bv, 18)); for (let k = 0; k < 6; k++) put('dark', blk(wd * 1.02, br * 1.4, sl * 0.08, bu + sl * (0.12 + k * 0.14), bv + br * 0.4)); }
  if (s.shroud === 'rail') { put(acc, blk(wd * 1.05, h * 0.42, sl, bu + sl / 2, bv - 0.002)); for (let k = 0; k < sl / 0.012; k += 2) { put('black', blk(wd * 0.75, 0.007, 0.007, bu + 0.01 + k * 0.012, bv + h * 0.21 + 0.004)); put('black', blk(0.007, 0.007, 0.007, bu + 0.01 + k * 0.012, bv, wd * 0.53)); } }
  if (s.shroud === 'cooling') { put(acc, tube(br * 2.6, sl, bu, bv, 24)); for (let k = 0; k < 9; k++) put(main, tube(br * 3.4, 0.006, bu + sl * (0.06 + k * 0.1), bv, 24)); }
  if (s.shroud === 'wood') put('wood', profile([[bu, bv - h * 0.28], [bu, bv + h * 0.16], [bu + sl, bv + h * 0.12], [bu + sl, bv - h * 0.22]], wd * 1.08, 0.008));
  if (s.fore) put('rubber', profile([[bu + sl * 0.35, bv - h * 0.26], [bu + sl * 0.55, bv - h * 0.26], [bu + sl * 0.52, bv - h * 0.26 - 0.08], [bu + sl * 0.38, bv - h * 0.26 - 0.08]], 0.028, 0.005));
  if (s.pump) put(acc === main ? 'black' : acc, tube(br * 1.6, bl * 0.32, bu + bl * 0.15, bv - br * 2.4, 18));
  // Magazine
  const mu = s.bullpup ? rear + 0.18 * L : pistol ? gu - 0.03 : front - 0.27 * L;
  if (s.mag === 'box') put(pistol ? 'dark' : acc === main ? 'black' : acc, profile([[mu - 0.032, -0.4 * h], [mu + 0.03, -0.4 * h], [mu + 0.034, -0.4 * h - 0.12 - L * 0.1], [mu - 0.028, -0.4 * h - 0.12 - L * 0.1]], wd * 0.7, 0.003));
  if (s.mag === 'curved') { const pts = []; for (let k = 0; k <= 8; k++) { const t = k / 8; pts.push([mu + 0.02 + t * t * 0.07, -0.4 * h - t * 0.2]); } for (let k = 8; k >= 0; k--) { const t = k / 8; pts.push([mu - 0.03 + t * t * 0.07, -0.4 * h - t * 0.2]); } put(acc === main ? 'black' : acc, profile(pts, wd * 0.7, 0.003)); }
  if (s.mag === 'drum') { put(acc, new THREE.CylinderGeometry(0.085, 0.085, wd * 1.3, 32).rotateZ(Math.PI / 2).translate(0, -0.42 * h - 0.08, -mu)); put('chrome', new THREE.CylinderGeometry(0.02, 0.02, wd * 1.32, 12).rotateZ(Math.PI / 2).translate(0, -0.42 * h - 0.08, -mu)); }
  if (s.mag === 'tube') put(acc === main ? 'gunmetal' : acc, tube(br * 1.1, bl * 0.75, bu, bv - br * 2.3, 14));
  if (s.mag === 'cell') { put('dark', blk(wd * 0.9, 0.05, 0.09, mu, -0.42 * h - 0.02)); if (glowMat) { (parts['__glow'] ??= []).push(blk(wd * 0.92, 0.012, 0.07, mu, -0.42 * h - 0.02)); } }
  if (s.mag === 'pan') put(acc, new THREE.CylinderGeometry(0.11, 0.11, 0.025, 36).translate(0, h * 0.5 + 0.02, -(rear + 0.5 * (front - rear))));
  if (s.mag === 'top') put('carbon', blk(wd * 0.9, 0.035, (front - rear) * 0.75, rear + (front - rear) * 0.5, h * 0.5 + 0.018));
  if (s.mag === 'cylinder') { const c = new THREE.CylinderGeometry(h * 0.36, h * 0.36, 0.06 + L * 0.05, 6).rotateX(-Math.PI / 2).translate(0, bv - 0.01, -(front - 0.03)); put(acc === 'wood' ? 'chrome' : acc, c); for (let k = 0; k < 6; k++) { const a = (k / 6) * Math.PI * 2; put('dark', tube(0.008, 0.07, front - 0.065, bv - 0.01 + Math.sin(a) * h * 0.22, 8, 0.008, Math.cos(a) * h * 0.22)); } }
  if (s.mag === 'belt') { put(acc, blk(0.07, 0.1, 0.11, mu, -0.42 * h - 0.04, wd / 2 + 0.03)); for (let k = 0; k < 7; k++) put('gold', blk(0.012, 0.012, 0.05, mu - 0.03 + k * 0.012, -0.42 * h + 0.03 - k * 0.008, wd / 2 + 0.02)); }
  // Stock
  const su = s.bullpup ? rear : rear; const sh = h;
  if (s.stock === 'fixed') put(acc, profile([[su + 0.01, 0.3 * sh], [su - 0.2, 0.28 * sh], [su - 0.25, 0.34 * sh], [su - 0.27, 0.3 * sh], [su - 0.27, -0.55 * sh], [su - 0.22, -0.6 * sh], [su + 0.01, -0.15 * sh]], wd * 0.95, 0.006));
  if (s.stock === 'heavy') put(acc, profile([[su + 0.01, 0.45 * sh], [su - 0.3, 0.42 * sh], [su - 0.33, 0.35 * sh], [su - 0.33, -0.75 * sh], [su - 0.26, -0.8 * sh], [su + 0.01, -0.25 * sh]], wd * 1.2, 0.008));
  if (s.stock === 'wood') put('wood', profile([[su + 0.01, 0.25 * sh], [su - 0.12, 0.18 * sh], [su - 0.3, 0.2 * sh], [su - 0.32, 0.12 * sh], [su - 0.31, -0.7 * sh], [su - 0.26, -0.72 * sh], [su - 0.08, -0.35 * sh], [su + 0.01, -0.3 * sh]], wd * 1.05, 0.01));
  if (s.stock === 'skeleton') { const g = profile([[su + 0.01, 0.3 * sh], [su - 0.26, 0.3 * sh], [su - 0.26, -0.6 * sh], [su - 0.22, -0.6 * sh], [su - 0.22, 0.2 * sh], [su + 0.01, 0.12 * sh]], wd * 0.6, 0.003); put(acc, g); put(acc, profile([[su + 0.01, -0.15 * sh], [su - 0.22, -0.5 * sh], [su - 0.22, -0.42 * sh], [su + 0.01, -0.05 * sh]], wd * 0.6, 0.003)); put('rubber', blk(wd * 0.8, sh * 0.95, 0.02, su - 0.27, -0.15 * sh)); }
  if (s.stock === 'folding') { put(acc, tube(0.006, 0.2, su - 0.2, 0.15 * sh, 8)); put(acc, tube(0.006, 0.2, su - 0.2, -0.25 * sh, 8)); put('rubber', blk(wd * 0.7, sh * 0.6, 0.015, su - 0.2, -0.05 * sh)); }
  // Optic
  const ou = rear + 0.45 * (front - rear), ov = h * 0.5 + 0.01;
  if (s.optic === 'iron') { put('black', blk(0.008, 0.03, 0.01, bu + bl * 0.9, bv + br + 0.012)); put('black', blk(0.022, 0.025, 0.012, rear + 0.08, ov + 0.012)); }
  if (s.optic === 'red') { put('black', blk(0.032, 0.035, 0.045, ou, ov + 0.018)); put('lens', blk(0.024, 0.024, 0.003, ou - 0.023, ov + 0.022)); }
  if (s.optic === 'holo') { put('black', blk(0.04, 0.012, 0.075, ou, ov + 0.006)); put('black', blk(0.006, 0.045, 0.012, ou + 0.03, ov + 0.03, 0.018)); put('black', blk(0.006, 0.045, 0.012, ou + 0.03, ov + 0.03, -0.018)); put('black', blk(0.042, 0.006, 0.012, ou + 0.03, ov + 0.055)); put('lens', blk(0.03, 0.036, 0.003, ou + 0.03, ov + 0.03)); }
  const scope = (len: number, r: number, bell: number) => {
    put('black', tube(r, len, ou - len / 2, ov + 0.04 + bell * 0.3, 24)); put('black', tube(bell, len * 0.22, ou + len * 0.5 - len * 0.22, ov + 0.04 + bell * 0.3, 28, r)); put('black', tube(r, len * 0.2, ou - len / 2 - len * 0.05, ov + 0.04 + bell * 0.3, 24, bell * 0.85));
    put('lens', tube(bell * 0.92, 0.003, ou + len * 0.5, ov + 0.04 + bell * 0.3, 28)); put('black', blk(0.016, 0.04, 0.02, ou + len * 0.2, ov + 0.02)); put('black', blk(0.016, 0.04, 0.02, ou - len * 0.2, ov + 0.02));
    put('black', tube(0.012, 0.02, ou, ov + 0.04 + bell * 0.3 + r, 12)); 
  };
  if (s.optic === 'acog') scope(0.13, 0.019, 0.026);
  if (s.optic === 'scope') scope(0.26, 0.016, 0.03);
  if (s.optic === 'long') scope(0.36, 0.018, 0.038);
  // Muzzle
  const mz = bu + bl;
  if (s.muzzle === 'brake') { put('black', blk(br * 3.2, br * 2.4, 0.06, mz + 0.03, bv)); for (let k = 0; k < 3; k++) put('dark', blk(br * 3.3, br * 0.6, 0.008, mz + 0.012 + k * 0.016, bv)); }
  if (s.muzzle === 'suppressor') put('black', tube(br * 2.6, 0.16 + L * 0.1, mz - 0.02, bv, 24));
  if (s.muzzle === 'flash') { put('black', tube(br * 1.5, 0.05, mz, bv, 6)); }
  if (s.muzzle === 'compensator') put('black', blk(br * 2.8, br * 2.4, 0.03, mz + 0.015, bv));
  if (s.muzzle === 'bell') put(acc, tube(br * 1.2, 0.06, mz, bv, 22, br * 2.3));
  if (s.muzzle === 'energy' && glowMat) (parts['__glow'] ??= []).push(new THREE.TorusGeometry(br * 2.1, br * 0.35, 8, 24).translate(0, bv, -(mz + 0.01)));
  if (s.coils && glowMat) for (let k = 0; k < s.coils; k++) (parts['__glow'] ??= []).push(new THREE.TorusGeometry(br * 2.3 + 0.004, 0.004, 6, 24).translate(0, bv, -(bu + 0.02 + (k + 0.5) * (Math.max(0.1, bl) * 0.8) / s.coils)));
  if (glowMat) (parts['__glow'] ??= []).push(blk(wd * 1.02, 0.006, (front - rear) * 0.5, rear + (front - rear) * 0.5, h * 0.05));
  for (const [k, geos] of Object.entries(parts)) {
    const mesh = new THREE.Mesh(mergeGeometries(geos.map(g => (g.index ? g.toNonIndexed() : g)).map(g => { g.deleteAttribute('uv1'); return g; }), false), k === '__glow' ? glowMat : F[k]);
    mesh.castShadow = true; group.add(mesh);
  }
  const muzzle = new THREE.Vector3(0, bv, -(mz + (s.muzzle === 'suppressor' ? 0.16 + L * 0.1 : 0.03)));
  return { group, muzzle, length: mz - rear + 0.3 };
}

async function buildReal(assets: Assets, s: ModelSpec, group: THREE.Group) {
  const m = await assets.model(s.real!);
  const inner = new THREE.Group();
  for (const p of m.parts) { const mesh = new THREE.Mesh(p.geo, p.mat); mesh.castShadow = true; inner.add(mesh); }
  const size = m.size; const axis = size.x >= size.z ? 'x' : 'z';
  // The muzzle end of a gun is the slimmer end: compare vertical extent at both ends
  let lo = { min: 9, max: -9 }, hi = { min: 9, max: -9 }; const ext = size[axis];
  for (const p of m.parts) { const a = p.geo.attributes.position; for (let i = 0; i < a.count; i++) { const v = axis === 'x' ? a.getX(i) : a.getZ(i), y = a.getY(i); const t = (v + ext / 2) / ext; const e = t < 0.18 ? lo : t > 0.82 ? hi : null; if (e) { e.min = Math.min(e.min, y); e.max = Math.max(e.max, y); } } }
  const muzzleHigh = hi.max - hi.min < lo.max - lo.min; // +axis end is the muzzle
  if (axis === 'x') inner.rotation.y = muzzleHigh ? Math.PI / 2 : -Math.PI / 2; else inner.rotation.y = muzzleHigh ? Math.PI : 0;
  const k = s.len / ext; inner.scale.setScalar(k);
  inner.position.set(0, -size.y * k * 0.45, s.len * 0.15);
  group.add(inner);
  return { group, muzzle: new THREE.Vector3(0, size.y * k * 0.25, -s.len * 0.35 - 0.02), length: s.len };
}
