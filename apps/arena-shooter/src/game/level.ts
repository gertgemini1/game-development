// @ts-nocheck — procedural level geometry
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { MapDef } from './maps';
import { Assets, instanceModel } from './assets';

export interface Box { minX: number; minY: number; minZ: number; maxX: number; maxY: number; maxZ: number; mat: string }
export const CELL = 1.5, STEP = 0.55;
const HC = 8, FLOOR = 4;
const CONTAINER_COLS = [0x8c2f24, 0x1f4f7a, 0x2f5f34, 0xb5651d, 0x6b6f73, 0x7a1f3d, 0xc9a227];

export function mulberry(a: number) {
  return () => { a |= 0; a = (a + 0x6d2b79f5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const hash = (i: number, j: number, k: number) => { let h = (i * 374761393 + j * 668265263 + k * 1274126177) | 0; h = Math.imul(h ^ (h >>> 13), 1274126177); return ((h ^ (h >>> 16)) >>> 0) / 4294967296; };
function vnoise(x: number, y: number, z: number, seed: number) {
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z); const xf = x - xi, yf = y - yi, zf = z - zi;
  const s = (t: number) => t * t * (3 - 2 * t); const u = s(xf), v = s(yf), w = s(zf); let r = 0;
  for (let a = 0; a < 2; a++) for (let b = 0; b < 2; b++) for (let c = 0; c < 2; c++) r += hash(xi + a + seed, yi + b, zi + c) * (a ? u : 1 - u) * (b ? v : 1 - v) * (c ? w : 1 - w);
  return r * 2 - 1;
}

/** Slab test: distance along the ray to the box, or -1. */
export function rayBox(ox: number, oy: number, oz: number, dx: number, dy: number, dz: number, maxT: number, b: any, pad = 0) {
  let t0 = 0, t1 = maxT;
  const o = [ox, oy, oz], d = [dx, dy, dz], mn = [b.minX - pad, b.minY - pad, b.minZ - pad], mx = [b.maxX + pad, b.maxY + pad, b.maxZ + pad];
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < 1e-9) { if (o[i] < mn[i] || o[i] > mx[i]) return -1; continue; }
    let a = (mn[i] - o[i]) / d[i], c = (mx[i] - o[i]) / d[i];
    if (a > c) { const s = a; a = c; c = s; }
    if (a > t0) t0 = a; if (c < t1) t1 = c; if (t0 > t1) return -1;
  }
  return t0;
}

export class Level {
  boxes: Box[] = []; group = new THREE.Group(); H: number; N: number; blocked: Uint8Array; rng: () => number;
  spawns: THREE.Vector3[] = []; spots: { pos: THREE.Vector3; reach: boolean; special?: string }[] = [];
  pads: { pos: THREE.Vector3; vel: THREE.Vector3 }[] = []; ports: { a: THREE.Vector3; b: THREE.Vector3; color: number }[] = [];
  hazards: { minX: number; maxX: number; minZ: number; maxZ: number }[] = []; lamps: { pos: THREE.Vector3; color: number; i: number; model?: string }[] = [];
  props = new Map<string, any[]>(); trees: { x: number; z: number; s: number; r: number }[] = []; shrubs: any[] = []; reserved: number[][] = [];
  tall: { x: number; z: number; top: number; w: number; d: number }[] = []; rooms: { x0: number; z0: number; x1: number; z1: number }[] = [];
  lavaMats: THREE.Material[] = []; animated: { obj: THREE.Object3D; spin: number }[] = []; ceil = 0;
  private hashMap = new Map<number, number[]>(); private stamp = 1; private marks: Uint32Array;
  private g: Float32Array; private from: Int32Array; private seen: Uint32Array; private closed: Uint32Array; private pstamp = 0;

  constructor(public map: MapDef) {
    this.rng = mulberry(map.seed); this.H = map.size / 2; this.N = Math.ceil(map.size / CELL);
    const n = this.N * this.N; this.blocked = new Uint8Array(n); this.g = new Float32Array(n); this.from = new Int32Array(n); this.seen = new Uint32Array(n); this.closed = new Uint32Array(n);
    if (map.indoor) this.genIndoor(); else this.genOutdoor();
    this.marks = new Uint32Array(this.boxes.length + 8);
    for (let i = 0; i < this.boxes.length; i++) this.index(i);
    this.buildGrid(); this.placeSpots();
  }
  r(a: number, b: number) { return a + this.rng() * (b - a); }
  pick<T>(a: T[]) { return a[Math.floor(this.rng() * a.length)]; }

  // ------------------------------------------------------------ primitives
  box(minX: number, minZ: number, maxX: number, maxZ: number, minY: number, maxY: number, mat: string) {
    if (maxX - minX < 0.01 || maxZ - minZ < 0.01 || maxY - minY < 0.01) return null;
    const b = { minX, minY, minZ, maxX, maxY, maxZ, mat }; this.boxes.push(b); return b;
  }
  add(x: number, z: number, w: number, d: number, h: number, mat: string, y = 0) { return this.box(x - w / 2, z - d / 2, x + w / 2, z + d / 2, y, y + h, mat); }
  fits(x: number, z: number, w: number, d: number, m = 3) {
    const H = this.H - 6;
    if (Math.abs(x) + w / 2 > H || Math.abs(z) + d / 2 > H) return false;
    return !this.reserved.some(([a, b, c, e]) => x + w / 2 + m > a && x - w / 2 - m < c && z + d / 2 + m > b && z - d / 2 - m < e);
  }
  reserve(x: number, z: number, w: number, d: number) { this.reserved.push([x - w / 2, z - d / 2, x + w / 2, z + d / 2]); }
  findSpot(w: number, d: number, m = 4, tries = 200) {
    for (let t = 0; t < tries; t++) { const x = this.r(-this.H + 10, this.H - 10), z = this.r(-this.H + 10, this.H - 10); if (this.fits(x, z, w, d, m)) return [x, z]; }
    return null;
  }
  prop(id: string, x: number, z: number, s: number, y = 0, r = this.rng() * 6.28, collide = true, w = 0, d = 0, h = 0) {
    let l = this.props.get(id); if (!l) { l = []; this.props.set(id, l); }
    l.push({ x, y, z, r, s, collide, w, d, h });
  }
  lamp(x: number, y: number, z: number, i = 1, model?: string, color = this.map.light.lamp) { this.lamps.push({ pos: new THREE.Vector3(x, y, z), color, i, model }); }

  /** Stairs climbing from y0 to y1 along (dx, dz). Returns run length. */
  stairs(x: number, z: number, dx: number, dz: number, y0: number, y1: number, width: number, mat = 'floor') {
    const n = Math.max(1, Math.ceil((y1 - y0) / 0.42)); const rise = (y1 - y0) / n, run = 0.62;
    for (let i = 0; i < n; i++) {
      const cx = x + dx * (i + 0.5) * run, cz = z + dz * (i + 0.5) * run;
      const w = dx ? run : width, d = dx ? width : run;
      this.add(cx, cz, w, d, rise * (i + 1), mat, y0);
    }
    return n * run;
  }
  /** A wall along x (axis 0) or z (axis 1) from a to b, with openings {c, w, lo, hi} in local height. */
  wall(axis: 0 | 1, fixed: number, a: number, b: number, y0: number, h: number, t: number, ops: { c: number; w: number; lo: number; hi: number }[], mat = 'wall') {
    const seg = (s: number, e: number, lo: number, hi: number) => {
      if (e - s < 0.05 || hi - lo < 0.05) return;
      if (axis === 0) this.box(s, fixed - t / 2, e, fixed + t / 2, y0 + lo, y0 + hi, mat); else this.box(fixed - t / 2, s, fixed + t / 2, e, y0 + lo, y0 + hi, mat);
    };
    const sorted = ops.filter(o => o.c - o.w / 2 > a + 0.3 && o.c + o.w / 2 < b - 0.3).sort((p, q) => p.c - q.c);
    let cur = a;
    for (const o of sorted) { const s = o.c - o.w / 2, e = o.c + o.w / 2; if (s < cur) continue; seg(cur, s, 0, h); seg(s, e, 0, o.lo); seg(s, e, o.hi, h); cur = e; }
    seg(cur, b, 0, h);
  }

  // ------------------------------------------------------------ structures
  building(cx: number, cz: number, w: number, d: number, floors: number, ruined = false) {
    const t = 0.5, x0 = cx - w / 2, x1 = cx + w / 2, z0 = cz - d / 2, z1 = cz + d / 2;
    // Stairwell along x in the north-west corner
    const sx = x0 + t + 0.4, sz = z0 + t + 0.3, sw = 1.8, slen = Math.ceil(FLOOR / 0.42) * 0.62;
    for (let f = 0; f < floors; f++) {
      const y0 = f * FLOOR; const winOps = (len: number, start: number) => {
        const ops = []; const n = Math.max(1, Math.floor(len / 4.5));
        for (let k = 0; k < n; k++) { const c = start + (len / n) * (k + 0.5); ops.push({ c, w: 1.7, lo: 1.0, hi: 2.5 }); }
        return ops;
      };
      const doorAt = (len: number, start: number) => ({ c: start + len * this.r(0.35, 0.65), w: 2.6, lo: 0, hi: 3 });
      const sideOps = (len: number, start: number, door: boolean) => { const o = winOps(len, start); if (door) { const dd = doorAt(len, start); return [...o.filter(q => Math.abs(q.c - dd.c) > 2.4), dd]; } return o; };
      const ground = f === 0;
      const skip = () => ruined && f > 0 && this.rng() < 0.3;
      if (!skip()) this.wall(0, z0 + t / 2, x0, x1, y0, FLOOR, t, sideOps(w, x0, ground));
      if (!skip()) this.wall(0, z1 - t / 2, x0, x1, y0, FLOOR, t, sideOps(w, x0, ground));
      if (!skip()) this.wall(1, x0 + t / 2, z0 + t, z1 - t, y0, FLOOR, t, sideOps(d - 2 * t, z0 + t, ground && this.rng() < 0.6));
      if (!skip()) this.wall(1, x1 - t / 2, z0 + t, z1 - t, y0, FLOOR, t, sideOps(d - 2 * t, z0 + t, ground));
      // Interior partition with a doorway
      if (w > 14) { const px = cx + this.r(-1, 3); this.wall(1, px, z0 + t + 2.6, z1 - t, y0, FLOOR - 0.3, 0.3, [{ c: this.r(z0 + 5, z1 - 3), w: 1.6, lo: 0, hi: 2.6 }]); }
      // Stairs up to the next floor (or the roof)
      this.stairs(sx, sz + sw / 2, 1, 0, y0, y0 + FLOOR - 0.3, sw);
      // Slab above this floor, with the stairwell hole
      const yT = y0 + FLOOR; const hx0 = sx - 0.2, hx1 = sx + slen + 0.4, hz0 = z0, hz1 = sz + sw + 0.2;
      const mat = f === floors - 1 ? 'roof' : 'floor';
      if (!(ruined && f === floors - 1 && this.rng() < 0.5)) {
        this.box(x0, hz1, x1, z1, yT - 0.3, yT, mat); this.box(x0, z0, hx0, hz1, yT - 0.3, yT, mat); this.box(hx1, z0, x1, hz1, yT - 0.3, yT, mat);
      }
      this.lamp(cx + w * 0.15, y0 + 3.3, cz + d * 0.15, 0.8);
      if (f > 0) this.spots.push({ pos: new THREE.Vector3(cx + this.r(-w / 4, w / 4), y0, cz + this.r(0, d / 4)), reach: false });
      // Furniture
      for (let k = 0; k < 2; k++) this.prop(this.pick(['wooden_crate_01', 'cardboard_box_01', 'old_military_crate', 'metal_toolbox']), cx + this.r(-w / 2 + 2, w / 2 - 2), cz + this.r(0, d / 2 - 2), 1.4, y0);
    }
    // Rooftop parapet with the stair opening
    const top = floors * FLOOR;
    this.wall(0, z1 - 0.2, x0, x1, top, 1.0, 0.4, []); this.wall(1, x1 - 0.2, z0, z1, top, 1.0, 0.4, []); this.wall(1, x0 + 0.2, sz + sw + 0.4, z1, top, 1.0, 0.4, []);
    this.wall(0, z0 + 0.2, sx + slen + 0.6, x1, top, 1.0, 0.4, []);
    this.spots.push({ pos: new THREE.Vector3(cx + w / 4, top, cz + d / 4), reach: false, special: 'roof' });
    this.tall.push({ x: cx, z: cz, top, w, d });
    // Doorstep entry lamp
    this.lamp(cx, 3.2, z1 + 0.6, 0.7);
  }

  /** A rock mesa with a cave maze carved through it. */
  mesa(cx: number, cz: number, gw: number, gd: number) {
    const C = 4.6, Hm = this.r(9, 12), ceil = 4.6; const x0 = cx - (gw * C) / 2, z0 = cz - (gd * C) / 2;
    const open = Array.from({ length: gd }, () => new Array(gw).fill(false));
    const carve = (i: number, j: number) => { if (i >= 0 && j >= 0 && i < gw && j < gd) open[j][i] = true; };
    // Recursive-backtracker maze on odd cells
    const stack = [[1, 1]]; carve(1, 1);
    while (stack.length) {
      const [i, j] = stack[stack.length - 1];
      const nb = [[2, 0], [-2, 0], [0, 2], [0, -2]].map(([a, b]) => [i + a, j + b, a, b]).filter(([a, b]) => a > 0 && b > 0 && a < gw - 1 && b < gd - 1 && !open[b][a]);
      if (!nb.length) { stack.pop(); continue; }
      const [a, b, da, db] = this.pick(nb); carve(i + da / 2, j + db / 2); carve(a, b); stack.push([a, b]);
    }
    // Loops and a chamber
    for (let k = 0; k < Math.floor(gw * gd * 0.06); k++) carve(1 + Math.floor(this.rng() * (gw - 2)), 1 + Math.floor(this.rng() * (gd - 2)));
    const ci = Math.floor(gw / 2), cj = Math.floor(gd / 2); for (let a = -1; a <= 1; a++) for (let b = -1; b <= 1; b++) carve(ci + a, cj + b);
    // Entrances on each side
    carve(0, 1 + 2 * Math.floor(this.rng() * ((gd - 2) / 2))); carve(gw - 1, 1 + 2 * Math.floor(this.rng() * ((gd - 2) / 2)));
    carve(1 + 2 * Math.floor(this.rng() * ((gw - 2) / 2)), 0); carve(1 + 2 * Math.floor(this.rng() * ((gw - 2) / 2)), gd - 1);
    for (let j = 0; j < gd; j++) {
      let i = 0;
      while (i < gw) {
        const o = open[j][i]; let e = i; while (e < gw && open[j][e] === o) e++;
        const a = x0 + i * C, b = x0 + e * C, zz0 = z0 + j * C, zz1 = zz0 + C;
        if (o) this.box(a, zz0, b, zz1, ceil, Hm, 'rock'); else this.box(a, zz0, b, zz1, 0, Hm, 'rock');
        i = e;
      }
    }
    for (let j = 1; j < gd - 1; j++) for (let i = 1; i < gw - 1; i++) {
      if (!open[j][i]) continue; const px = x0 + (i + 0.5) * C, pz = z0 + (j + 0.5) * C;
      if (this.rng() < 0.12) this.lamp(px, ceil - 0.6, pz, 0.9, 'hanging_industrial_lamp');
      if (this.rng() < 0.05) this.prop(this.pick(['wooden_crate_01', 'barrel_03', 'old_military_crate']), px + 1.2, pz + 1.2, 1.3);
    }
    this.spots.push({ pos: new THREE.Vector3(x0 + (ci + 0.5) * C, 0, z0 + (cj + 0.5) * C), reach: true, special: 'cave' });
    this.spots.push({ pos: new THREE.Vector3(cx, Hm, cz), reach: false, special: 'roof' });
    this.tall.push({ x: cx, z: cz, top: Hm, w: gw * C, d: gd * C });
    this.reserve(cx, cz, gw * C, gd * C);
  }
  tower(x: number, z: number) {
    const h = this.r(6.5, 8.5), s = 5;
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) this.add(x + a * (s / 2 - 0.3), z + b * (s / 2 - 0.3), 0.5, 0.5, h, 'wood');
    this.add(x, z, s, s, 0.3, 'wood', h - 0.3);
    this.wall(0, z - s / 2 + 0.1, x - s / 2, x + s / 2, h, 1.1, 0.2, [], 'wood'); this.wall(0, z + s / 2 - 0.1, x - s / 2, x + s / 2, h, 1.1, 0.2, [], 'wood');
    this.wall(1, x + s / 2 - 0.1, z - s / 2, z + s / 2, h, 1.1, 0.2, [], 'wood');
    this.stairs(x - s / 2 - (Math.ceil(h / 0.42) * 0.62), z, 1, 0, 0, h - 0.3, 1.6, 'wood');
    this.add(x, z, s + 0.8, s + 0.8, 0.25, 'roof', h + 2.6);
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) this.add(x + a * (s / 2 - 0.3), z + b * (s / 2 - 0.3), 0.25, 0.25, 2.6, 'wood', h);
    this.spots.push({ pos: new THREE.Vector3(x, h, z), reach: false, special: 'tower' });
    this.lamp(x, h + 2.2, z, 0.7);
    this.reserve(x - 4, z, s + 12, s + 2);
  }
  catwalk(x: number, z: number, len: number, alongX: boolean, h = 5.5) {
    const w = 3; const dx = alongX ? 1 : 0, dz = alongX ? 0 : 1;
    const [x0, z0] = [x - dx * len / 2, z - dz * len / 2], [x1, z1] = [x + dx * len / 2, z + dz * len / 2];
    if (alongX) this.box(x0, z - w / 2, x1, z + w / 2, h - 0.3, h, 'metal'); else this.box(x - w / 2, z0, x + w / 2, z1, h - 0.3, h, 'metal');
    for (let k = 0; k <= len; k += 8) { const px = x0 + dx * k, pz = z0 + dz * k; this.add(px, pz, 0.5, 0.5, h - 0.3, 'metal'); }
    if (alongX) { this.wall(0, z - w / 2 + 0.05, x0, x1, h, 1.0, 0.1, [], 'metal'); this.wall(0, z + w / 2 - 0.05, x0, x1, h, 1.0, 0.1, [], 'metal'); }
    else { this.wall(1, x - w / 2 + 0.05, z0, z1, h, 1.0, 0.1, [], 'metal'); this.wall(1, x + w / 2 - 0.05, z0, z1, h, 1.0, 0.1, [], 'metal'); }
    const run = Math.ceil((h - 0.3) / 0.42) * 0.62;
    this.stairs(x0 - dx * run, z0 - dz * run, dx, dz, 0, h - 0.3, w - 0.3, 'metal');
    this.stairs(x1 + dx * run, z1 + dz * run, -dx, -dz, 0, h - 0.3, w - 0.3, 'metal');
    this.spots.push({ pos: new THREE.Vector3(x, h, z), reach: false });
    this.lamp(x, h + 2.5, z, 0.6);
  }
  containerStack(x: number, z: number, rot: boolean) {
    const L = 6.1, W = 2.45, Hh = 2.6; const n = 1 + Math.floor(this.rng() * 3);
    for (let k = 0; k < n; k++) {
      const ox = (this.rng() - 0.5) * 0.3, col = this.pick(CONTAINER_COLS);
      this.add(x + ox, z, rot ? W : L, rot ? L : W, Hh, `container:${col}`, k * Hh);
    }
    if (n >= 2) this.spots.push({ pos: new THREE.Vector3(x, n * Hh, z), reach: false });
  }
  lavaPool(x: number, z: number, w: number, d: number) {
    this.hazards.push({ minX: x - w / 2, maxX: x + w / 2, minZ: z - d / 2, maxZ: z + d / 2 });
    const t = 0.8; this.add(x, z - d / 2 - t / 2, w + 2 * t, t, 0.35, 'rock'); this.add(x, z + d / 2 + t / 2, w + 2 * t, t, 0.35, 'rock');
    this.add(x - w / 2 - t / 2, z, t, d, 0.35, 'rock'); this.add(x + w / 2 + t / 2, z, t, d, 0.35, 'rock');
    for (let k = 0; k < 2; k++) this.lamp(x + this.r(-w / 3, w / 3), 1.2, z + this.r(-d / 3, d / 3), 1.6, undefined, 0xff5a1a);
  }
  centerpiece(kind: string) {
    if (kind === 'keep') {
      this.add(0, 0, 16, 16, 5, 'wall'); this.wall(0, -7.8, -8, 8, 5, 1.1, 0.4, [{ c: 0, w: 2.4, lo: 0, hi: 2 }]); this.wall(0, 7.8, -8, 8, 5, 1.1, 0.4, [{ c: 0, w: 2.4, lo: 0, hi: 2 }]);
      this.wall(1, -7.8, -8, 8, 5, 1.1, 0.4, []); this.wall(1, 7.8, -8, 8, 5, 1.1, 0.4, []);
      const run = Math.ceil(5 / 0.42) * 0.62; this.stairs(-1.2, -8 - run, 0, 1, 0, 5, 2.6, 'wall'); this.stairs(1.2, 8 + run, 0, -1, 0, 5, 2.6, 'wall');
      this.add(0, 0, 6, 6, 4.5, 'wall', 5); this.pads.push({ pos: new THREE.Vector3(-5, 5, 0), vel: new THREE.Vector3(4.5, 14, 0) });
      this.spots.push({ pos: new THREE.Vector3(0, 9.5, 0), reach: false, special: 'mega' });
      for (const [a, b] of [[-1, -1], [1, 1], [1, -1], [-1, 1]]) this.lamp(a * 7, 6.6, b * 7, 1);
      this.reserve(0, 0, 22, 40); this.tall.push({ x: 0, z: 0, top: 5, w: 16, d: 16 });
    } else if (kind === 'crane') {
      for (const s of [-1, 1]) { this.add(s * 12, -2, 2, 2, 18, 'metal'); this.add(s * 12, 2, 2, 2, 18, 'metal'); }
      this.add(0, 0, 30, 3.4, 1.2, 'metal', 18); this.wall(0, -1.6, -15, 15, 19.2, 1, 0.1, [], 'metal'); this.wall(0, 1.6, -15, 15, 19.2, 1, 0.1, [], 'metal');
      this.add(3, 0, 6.1, 2.45, 2.6, 'container:9183783', 9); this.add(3, 0, 0.3, 0.3, 6.8, 'metal', 11.6);
      this.pads.push({ pos: new THREE.Vector3(-12, 0, 6), vel: new THREE.Vector3(1.5, 22, -1.8) });
      this.spots.push({ pos: new THREE.Vector3(0, 19.2, 0), reach: false, special: 'quad' });
      this.lamp(0, 17, 0, 1.5, 'flood_lights'); this.reserve(0, 0, 32, 12);
    } else if (kind === 'tower') {
      this.building(0, 0, 12, 12, 4); this.reserve(0, 0, 18, 18);
      this.spots.push({ pos: new THREE.Vector3(2, 16, 2), reach: false, special: 'mega' });
    } else if (kind === 'shrine') {
      for (let k = 0; k < 10; k++) { const a = (k / 10) * Math.PI * 2; this.add(Math.cos(a) * 13, Math.sin(a) * 13, 1.6, 1.6, k % 3 === 0 ? 3.5 : 7, 'wall'); }
      this.add(0, 0, 6, 6, 1.2, 'floor'); this.add(0, 0, 3, 3, 0.4, 'wall', 1.2);
      this.spots.push({ pos: new THREE.Vector3(0, 1.6, 0), reach: true, special: 'quad' });
      for (let k = 0; k < 4; k++) { const a = (k / 4) * Math.PI * 2 + 0.4; this.lamp(Math.cos(a) * 9, 2, Math.sin(a) * 9, 1.4); }
      this.reserve(0, 0, 30, 30);
    } else if (kind === 'reactor') {
      this.add(0, 0, 7, 7, this.ceil || 12, 'metal');
      this.catwalkRing(0, 0, 11, 5.5);
      this.spots.push({ pos: new THREE.Vector3(9, 5.5, 0), reach: false, special: 'mega' });
      for (let k = 0; k < 4; k++) { const a = (k / 4) * Math.PI * 2; this.lamp(Math.cos(a) * 4.2, 3, Math.sin(a) * 4.2, 2, undefined, 0x38bdf8); }
      this.reserve(0, 0, 30, 30);
    }
  }
  catwalkRing(x: number, z: number, r: number, h: number) {
    const w = 3;
    this.box(x - r - w / 2, z - r - w / 2, x + r + w / 2, z - r + w / 2, h - 0.3, h, 'metal'); this.box(x - r - w / 2, z + r - w / 2, x + r + w / 2, z + r + w / 2, h - 0.3, h, 'metal');
    this.box(x - r - w / 2, z - r + w / 2, x - r + w / 2, z + r - w / 2, h - 0.3, h, 'metal'); this.box(x + r - w / 2, z - r + w / 2, x + r + w / 2, z + r - w / 2, h - 0.3, h, 'metal');
    for (const [a, b] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) this.add(x + a * r, z + b * r, 0.5, 0.5, h - 0.3, 'metal');
    const run = Math.ceil((h - 0.3) / 0.42) * 0.62; this.stairs(x + r + w / 2 + run, z, -1, 0, 0, h - 0.3, 2.4, 'metal');
  }

  // ------------------------------------------------------------ outdoor maps
  genOutdoor() {
    const m = this.map, f = m.f, H = this.H;
    // Cliffs ring the map
    for (const side of [0, 1, 2, 3]) {
      let a = -H - 12;
      while (a < H + 12) {
        const len = this.r(18, 34), h = this.r(14, 26), th = this.r(8, 14), inset = this.r(-1, 2);
        const c = a + len / 2;
        if (side === 0) this.box(a, -H - th + inset, a + len, -H + inset, 0, h, 'cliff');
        if (side === 1) this.box(a, H - inset, a + len, H + th - inset, 0, h, 'cliff');
        if (side === 2) this.box(-H - th + inset, a, -H + inset, a + len, 0, h, 'cliff');
        if (side === 3) this.box(H - inset, a, H + th - inset, a + len, 0, h, 'cliff');
        a += len - 2; void c;
      }
    }
    this.centerpiece(f.center);
    for (let k = 0; k < f.caves; k++) { const gw = 7 + 2 * Math.floor(this.rng() * 3), gd = 7 + 2 * Math.floor(this.rng() * 2); const s = this.findSpot(gw * 4.6, gd * 4.6, 8); if (s) this.mesa(s[0], s[1], gw, gd); }
    for (let k = 0; k < f.buildings; k++) {
      const w = this.r(13, 22), d = this.r(11, 17); const s = this.findSpot(w + 8, d + 4, 6); if (!s) continue;
      this.building(s[0], s[1], w, d, 1 + Math.floor(this.rng() * f.floors), m.id === 'dusk' || m.id === 'ember'); this.reserve(s[0], s[1], w + 8, d + 4);
    }
    for (let k = 0; k < f.towers; k++) { const s = this.findSpot(18, 8, 4); if (s) this.tower(s[0], s[1]); }
    for (let k = 0; k < f.catwalks; k++) { const len = this.r(24, 40), ax = this.rng() < 0.5; const run = 8; const s = this.findSpot(ax ? len + run * 2 + 4 : 5, ax ? 5 : len + run * 2 + 4, 3); if (!s) continue; this.catwalk(s[0], s[1], len, ax); this.reserve(s[0], s[1], ax ? len + 20 : 5, ax ? 5 : len + 20); }
    for (let k = 0, placed = 0; k < 200 && placed < f.containers; k++) {
      const rot = this.rng() < 0.5; const rows = 1 + Math.floor(this.rng() * 3), cols = 2 + Math.floor(this.rng() * 4);
      const w = rot ? cols * 3.4 : 6.6 * rows, d = rot ? rows * 6.6 : cols * 3.4; const s = this.findSpot(w, d, 4, 30); if (!s) continue;
      for (let i = 0; i < cols; i++) for (let j = 0; j < rows; j++) if (this.rng() < 0.85) {
        const x = rot ? s[0] - w / 2 + 1.7 + i * 3.4 : s[0] - w / 2 + 3.3 + j * 6.6, z = rot ? s[1] - d / 2 + 3.3 + j * 6.6 : s[1] - d / 2 + 1.7 + i * 3.4;
        this.containerStack(x, z, rot); placed++;
      }
      this.reserve(s[0], s[1], w, d);
    }
    for (let k = 0; k < f.lava; k++) { const w = this.r(8, 20), d = this.r(6, 14); const s = this.findSpot(w + 4, d + 4, 4); if (s) { this.lavaPool(s[0], s[1], w, d); this.reserve(s[0], s[1], w + 3, d + 3); } }
    this.scatter();
  }
  scatter() {
    const f = this.map.f, H = this.H;
    for (let k = 0; k < f.walls; k++) {
      const long = this.r(4, 11), rot = this.rng() < 0.5, tall = this.rng() < 0.4, h = tall ? this.r(2.6, 3.8) : this.r(1.1, 1.4);
      const w = rot ? 0.8 : long, d = rot ? long : 0.8; const s = this.findSpot(w, d, 3, 40); if (!s) continue;
      this.add(s[0], s[1], w, d, h, 'wall'); this.reserve(s[0], s[1], w, d);
    }
    const crateIds = ['wooden_military_crate', 'old_military_crate', 'wooden_crate_01'];
    for (let k = 0; k < f.crates; k++) { const s = this.findSpot(3, 3, 2.5, 40); if (!s) continue; this.crateCluster(s[0], s[1], crateIds); this.reserve(s[0], s[1], 3.5, 3.5); }
    for (let k = 0; k < f.rocks; k++) {
      const big = this.rng() < 0.35; const s = this.findSpot(big ? 7 : 4, big ? 6 : 3, 3, 30); if (!s) continue;
      if (big) this.prop('rock_face_01', s[0], s[1], this.r(1, 1.5)); else this.prop('namaqualand_boulder_02', s[0], s[1], this.r(1.2, 2.6));
      this.reserve(s[0], s[1], big ? 6 : 4, big ? 5 : 3);
    }
    for (let k = 0; k < f.trees; k++) { const s = this.findSpot(2, 2, 1.5, 30); if (!s) continue; this.trees.push({ x: s[0], z: s[1], s: this.r(0.8, 1.5), r: this.rng() * 6 }); this.add(s[0], s[1], 0.7, 0.7, 7, 'invisible'); this.reserve(s[0], s[1], 1.5, 1.5); }
    if (f.trees || this.map.id === 'quarry' || this.map.id === 'citadel') for (let k = 0; k < (f.trees ? 120 : 30); k++) { const s = this.findSpot(1.5, 1.5, 0.5, 10); if (s) this.shrubs.push({ x: s[0], y: 0, z: s[1], r: this.rng() * 6, s: this.r(0.5, 1.2) }); }
    for (let k = 0; k < 40; k++) { const s = this.findSpot(1.6, 1.6, 2, 20); if (!s) continue; const id = this.pick(this.map.f.props); this.prop(id, s[0], s[1], id === 'covered_car' ? 1 : id === 'flood_lights' || id === 'street_lamp_01' ? 1.2 : 1.6); if (id === 'street_lamp_01') this.lamp(s[0], 4.4, s[1], 0.9); if (id === 'flood_lights') this.lamp(s[0], 2.6, s[1], 1.1); this.reserve(s[0], s[1], 2, 2); }
    for (let k = 0; k < f.jumpPads; k++) {
      const t = this.tall[k % Math.max(1, this.tall.length)]; if (!t) break;
      const side = this.pick([[1, 0], [-1, 0], [0, 1], [0, -1]]); const off = (side[0] ? t.w : t.d) / 2 + 2.5;
      const px = t.x + side[0] * off, pz = t.z + side[1] * off; if (Math.abs(px) > H - 8 || Math.abs(pz) > H - 8) continue;
      const vy = Math.sqrt(2 * 24 * (t.top + 2.5)); const air = (2 * vy) / 24;
      this.pads.push({ pos: new THREE.Vector3(px, 0, pz), vel: new THREE.Vector3(-side[0] * (off + 1) / air * 1.6, vy, -side[1] * (off + 1) / air * 1.6) });
    }
    for (let k = 0; k < f.teleporters; k++) {
      const a = this.findSpot(3, 3, 3, 60), b = this.findSpot(3, 3, 3, 60); if (!a || !b) continue;
      if (Math.hypot(a[0] - b[0], a[1] - b[1]) < this.H * 0.6) continue;
      this.ports.push({ a: new THREE.Vector3(a[0], 0, a[1]), b: new THREE.Vector3(b[0], 0, b[1]), color: [0x22d3ee, 0xf472b6, 0xa3e635][k % 3] });
      this.reserve(a[0], a[1], 3, 3); this.reserve(b[0], b[1], 3, 3);
    }
  }
  crateCluster(x: number, z: number, ids: string[], y = 0) {
    const id = this.pick(ids); this.prop(id, x, z, 2.2, y, this.pick([0, Math.PI / 2]));
    if (this.rng() < 0.5) this.prop(this.pick(ids), x + this.r(-0.3, 0.3), z + this.r(-0.3, 0.3), 2, y + 0.9, this.pick([0, Math.PI / 2]));
    if (this.rng() < 0.4) this.prop(this.pick(['barrel_03', 'propane_tank', 'metal_jerrycan']), x + 2, z + this.r(-1, 1), 1.4, y);
  }

  // ------------------------------------------------------------ indoor maps
  genIndoor() {
    const m = this.map, H = this.H; const cavey = !!m.f.cavey;
    const Hc = m.id === 'foundry' ? 14 : cavey ? 6 : 9; this.ceil = Hc;
    const wallMat = cavey ? 'cliff' : 'wall';
    // Shell
    this.box(-H - 4, -H - 4, H + 4, H + 4, Hc, Hc + 1.5, 'roof');
    this.box(-H - 4, -H - 4, H + 4, -H, 0, Hc, wallMat); this.box(-H - 4, H, H + 4, H + 4, 0, Hc, wallMat);
    this.box(-H - 4, -H, -H, H, 0, Hc, wallMat); this.box(H, -H, H + 4, H, 0, Hc, wallMat);
    // BSP rooms: every split wall gets doorways, so everything connects
    const minRoom = cavey ? 22 : 26; const doorH = Math.min(Hc - 1, m.id === 'foundry' ? 5 : 3.2);
    const split = (x0: number, z0: number, x1: number, z1: number, depth: number) => {
      const w = x1 - x0, d = z1 - z0;
      if ((w < minRoom * 2 && d < minRoom * 2) || depth > 5) { this.rooms.push({ x0, z0, x1, z1 }); return; }
      const alongX = w > d ? false : true; // wall runs along x when splitting z
      if (!alongX) {
        const sx = x0 + w * this.r(0.38, 0.62); const nd = Math.max(1, Math.floor(d / 22));
        const ops = Array.from({ length: nd + (this.rng() < 0.5 ? 1 : 0) }, (_, k) => ({ c: z0 + (d / (nd + 1)) * (k + 0.5 + this.r(0, 0.5)), w: this.r(3, 5), lo: 0, hi: doorH }));
        this.wall(1, sx, z0, z1, 0, Hc, cavey ? this.r(2, 3.5) : 0.8, ops, wallMat);
        split(x0, z0, sx, z1, depth + 1); split(sx, z0, x1, z1, depth + 1);
      } else {
        const sz = z0 + d * this.r(0.38, 0.62); const nd = Math.max(1, Math.floor(w / 22));
        const ops = Array.from({ length: nd + (this.rng() < 0.5 ? 1 : 0) }, (_, k) => ({ c: x0 + (w / (nd + 1)) * (k + 0.5 + this.r(0, 0.5)), w: this.r(3, 5), lo: 0, hi: doorH }));
        this.wall(0, sz, x0, x1, 0, Hc, cavey ? this.r(2, 3.5) : 0.8, ops, wallMat);
        split(x0, z0, x1, sz, depth + 1); split(x0, sz, x1, z1, depth + 1);
      }
    };
    split(-H, -H, H, H, 0);
    this.reserved.push(...this.boxes.filter(b => b.maxY - b.minY > 2 && b.mat !== 'roof').map(b => [b.minX, b.minZ, b.maxX, b.maxZ]));
    // The room nearest the centre gets the centrepiece
    const center = this.rooms.reduce((a, b) => (Math.hypot((a.x0 + a.x1) / 2, (a.z0 + a.z1) / 2) < Math.hypot((b.x0 + b.x1) / 2, (b.z0 + b.z1) / 2) ? a : b));
    for (const rm of this.rooms) {
      const cx = (rm.x0 + rm.x1) / 2, cz = (rm.z0 + rm.z1) / 2, w = rm.x1 - rm.x0, d = rm.z1 - rm.z0;
      const lampModel = cavey ? undefined : 'hanging_industrial_lamp';
      this.lamp(cx, Hc - 1.6, cz, cavey ? 1.2 : 1.4, lampModel); if (w * d > 900) { this.lamp(cx - w / 4, Hc - 1.6, cz - d / 4, 1, lampModel); this.lamp(cx + w / 4, Hc - 1.6, cz + d / 4, 1, lampModel); }
      if (rm === center && m.f.center !== 'none') {
        if (m.f.center === 'reactor') { const g = this.reserved.length; this.addCenterAt(cx, cz); void g; }
        else { this.add(cx, cz, 5, 5, 1, 'floor'); this.spots.push({ pos: new THREE.Vector3(cx, 1, cz), reach: true, special: 'quad' }); for (let k = 0; k < 6; k++) { const a = k / 6 * Math.PI * 2; this.add(cx + Math.cos(a) * 7, cz + Math.sin(a) * 7, 1.4, 1.4, Hc, 'wall'); } }
        continue;
      }
      // Pillars
      if (w > 18 && d > 18) for (const [a, b] of [[-1, -1], [1, 1], [-1, 1], [1, -1]]) if (this.rng() < 0.7) this.add(cx + a * w / 4, cz + b * d / 4, cavey ? 2 : 1.2, cavey ? 2 : 1.2, Hc, cavey ? 'cliff' : 'wall');
      // Mezzanines / catwalks
      if (m.f.catwalks && this.rng() < 0.55 && w > 22 && d > 22) {
        const h = m.id === 'foundry' ? 6 : 4.2; if (Hc - h > 3) { const ax = w > d; this.catwalk(cx, cz, (ax ? w : d) * 0.5, ax, h); }
      }
      if (m.f.lava && this.rng() < 0.35 && w > 20 && d > 20) this.lavaPool(cx + w / 5, cz - d / 5, w / 4, d / 4);
      if (cavey) for (let k = 0; k < 6; k++) { const a = this.rng() * 6.28; this.add(cx + Math.cos(a) * w * 0.35, cz + Math.sin(a) * d * 0.35, this.r(1, 2.5), this.r(1, 2.5), this.r(1.2, 2.4), 'cliff'); }
      for (let k = 0; k < 3; k++) { const x = this.r(rm.x0 + 3, rm.x1 - 3), z = this.r(rm.z0 + 3, rm.z1 - 3); if (this.fits(x, z, 3, 3, 1)) { this.crateCluster(x, z, ['wooden_military_crate', 'old_military_crate', 'wooden_crate_01']); this.reserve(x, z, 3, 3); } }
      for (let k = 0; k < 4; k++) { const x = this.r(rm.x0 + 2, rm.x1 - 2), z = this.r(rm.z0 + 2, rm.z1 - 2); if (this.fits(x, z, 2, 2, 1)) { const id = this.pick(m.f.props); this.prop(id, x, z, id === 'steel_frame_shelves_01' ? 0.17 : 1.5); this.reserve(x, z, 2, 2); } }
      if (m.f.containers && this.rng() < 0.3) { const x = cx - w / 4, z = cz + d / 4; if (this.fits(x, z, 7, 3, 1)) { this.containerStack(x, z, false); this.reserve(x, z, 7, 3); } }
    }
    for (let k = 0; k < m.f.jumpPads; k++) { const rm = this.pick(this.rooms.filter(r => r !== center)); const cs = this.spots.filter(s => !s.reach && s.pos.y > 3); if (!cs.length) break; const t = this.pick(cs); const px = t.pos.x + 4, pz = t.pos.z; if (!this.fits(px, pz, 2, 2, 0.5)) continue; const vy = Math.sqrt(2 * 24 * (t.pos.y + 2)); this.pads.push({ pos: new THREE.Vector3(px, 0, pz), vel: new THREE.Vector3(-2.5, vy, 0) }); void rm; }
    for (let k = 0; k < m.f.teleporters; k++) {
      const ra = this.rooms[Math.floor(this.rng() * this.rooms.length)], rb = this.rooms[Math.floor(this.rng() * this.rooms.length)]; if (ra === rb) continue;
      const a = [(ra.x0 + ra.x1) / 2 + 4, (ra.z0 + ra.z1) / 2 - 4], b = [(rb.x0 + rb.x1) / 2 - 4, (rb.z0 + rb.z1) / 2 + 4];
      if (!this.fits(a[0], a[1], 2.5, 2.5, 0.5) || !this.fits(b[0], b[1], 2.5, 2.5, 0.5)) continue;
      this.ports.push({ a: new THREE.Vector3(a[0], 0, a[1]), b: new THREE.Vector3(b[0], 0, b[1]), color: [0x22d3ee, 0xf472b6, 0xa3e635][k % 3] }); this.reserve(a[0], a[1], 2.5, 2.5); this.reserve(b[0], b[1], 2.5, 2.5);
    }
  }
  addCenterAt(cx: number, cz: number) {
    this.add(cx, cz, 7, 7, this.ceil, 'metal'); this.catwalkRing(cx, cz, 11, 5.5);
    this.spots.push({ pos: new THREE.Vector3(cx + 11, 5.5, cz), reach: false, special: 'mega' });
    for (let k = 0; k < 4; k++) { const a = (k / 4) * Math.PI * 2; this.lamp(cx + Math.cos(a) * 4.4, 3, cz + Math.sin(a) * 4.4, 2, undefined, 0x38bdf8); }
    this.reserve(cx, cz, 30, 30);
  }

  // ------------------------------------------------------------ spatial hash
  key(i: number, j: number) { return (i + 2048) * 4096 + (j + 2048); }
  index(bi: number) {
    const b = this.boxes[bi];
    for (let i = Math.floor(b.minX / HC); i <= Math.floor(b.maxX / HC); i++) for (let j = Math.floor(b.minZ / HC); j <= Math.floor(b.maxZ / HC); j++) {
      const k = this.key(i, j); let l = this.hashMap.get(k); if (!l) { l = []; this.hashMap.set(k, l); } l.push(bi);
    }
  }
  /** Boxes overlapping an x/z rectangle. Reuses one array. */
  private qbuf: Box[] = [];
  query(minX: number, maxX: number, minZ: number, maxZ: number) {
    const out = this.qbuf; out.length = 0; const st = ++this.stamp;
    for (let i = Math.floor(minX / HC); i <= Math.floor(maxX / HC); i++) for (let j = Math.floor(minZ / HC); j <= Math.floor(maxZ / HC); j++) {
      const l = this.hashMap.get(this.key(i, j)); if (!l) continue;
      for (const bi of l) { if (this.marks[bi] === st) continue; this.marks[bi] = st; out.push(this.boxes[bi]); }
    }
    return out;
  }
  /** Distance to the first solid surface along a ray (DDA through the hash). */
  ray(o: THREE.Vector3, d: THREE.Vector3, maxT: number, skipThin = false) {
    let best = maxT;
    if (d.y < -1e-6) { const t = -o.y / d.y; if (t >= 0 && t < best) best = t; }
    const st = ++this.stamp; let i = Math.floor(o.x / HC), j = Math.floor(o.z / HC);
    const si = d.x > 0 ? 1 : -1, sj = d.z > 0 ? 1 : -1;
    const tdx = Math.abs(d.x) > 1e-9 ? HC / Math.abs(d.x) : Infinity, tdz = Math.abs(d.z) > 1e-9 ? HC / Math.abs(d.z) : Infinity;
    let tx = Math.abs(d.x) > 1e-9 ? ((si > 0 ? (i + 1) * HC - o.x : o.x - i * HC) / Math.abs(d.x)) : Infinity;
    let tz = Math.abs(d.z) > 1e-9 ? ((sj > 0 ? (j + 1) * HC - o.z : o.z - j * HC) / Math.abs(d.z)) : Infinity;
    let tEnter = 0;
    for (let n = 0; n < 400 && tEnter <= best; n++) {
      const l = this.hashMap.get(this.key(i, j));
      if (l) for (const bi of l) {
        if (this.marks[bi] === st) continue; this.marks[bi] = st; const b = this.boxes[bi];
        if (b.mat === 'invisible' && skipThin) continue;
        const t = rayBox(o.x, o.y, o.z, d.x, d.y, d.z, best, b); if (t >= 0 && t < best) best = t;
      }
      if (tx < tz) { tEnter = tx; tx += tdx; i += si; } else { tEnter = tz; tz += tdz; j += sj; }
    }
    return best;
  }
  los(a: THREE.Vector3, b: THREE.Vector3) {
    const d = b.clone().sub(a); const L = d.length(); if (L < 0.01) return true; d.divideScalar(L);
    return this.ray(a, d, L) >= L - 0.05;
  }
  inHazard(x: number, z: number) { return this.hazards.some(h => x > h.minX && x < h.maxX && z > h.minZ && z < h.maxZ); }

  // ------------------------------------------------------------ navigation grid (ground level)
  cell(x: number, z: number) { const i = Math.floor((x + this.H) / CELL), j = Math.floor((z + this.H) / CELL); return i < 0 || j < 0 || i >= this.N || j >= this.N ? -1 : j * this.N + i; }
  center(c: number, y = 0) { return new THREE.Vector3(-this.H + (c % this.N + 0.5) * CELL, y, -this.H + (Math.floor(c / this.N) + 0.5) * CELL); }
  buildGrid() {
    const pad = 0.45, h = CELL / 2 + pad;
    for (let c = 0; c < this.N * this.N; c++) {
      const p = this.center(c);
      const near = this.query(p.x - h, p.x + h, p.z - h, p.z + h);
      let blocked = 0; for (const b of near) if (b.minY < 1.7 && b.maxY > STEP + 0.05 && p.x + h > b.minX && p.x - h < b.maxX && p.z + h > b.minZ && p.z - h < b.maxZ) { blocked = 1; break; }
      if (!blocked && this.inHazard(p.x, p.z)) blocked = 2;
      this.blocked[c] = blocked;
    }
  }
  clear(c: number, ring = 1) {
    const i = c % this.N, j = Math.floor(c / this.N);
    for (let dj = -ring; dj <= ring; dj++) for (let di = -ring; di <= ring; di++) { const a = i + di, b = j + dj; if (a < 0 || b < 0 || a >= this.N || b >= this.N || this.blocked[b * this.N + a]) return false; }
    return true;
  }
  nearestFree(c: number) {
    if (c < 0) return -1; if (!this.blocked[c]) return c;
    const i0 = c % this.N, j0 = Math.floor(c / this.N);
    for (let r = 1; r < 10; r++) for (let dj = -r; dj <= r; dj++) for (let di = -r; di <= r; di++) { const a = i0 + di, b = j0 + dj; if (a >= 0 && b >= 0 && a < this.N && b < this.N && !this.blocked[b * this.N + a]) return b * this.N + a; }
    return -1;
  }
  gridLos(a: THREE.Vector3, b: THREE.Vector3) {
    const L = Math.hypot(b.x - a.x, b.z - a.z); const n = Math.ceil(L / (CELL * 0.5));
    for (let k = 1; k < n; k++) { const c = this.cell(a.x + (b.x - a.x) * k / n, a.z + (b.z - a.z) * k / n); if (c < 0 || this.blocked[c]) return false; }
    return true;
  }
  path(from: THREE.Vector3, to: THREE.Vector3): THREE.Vector3[] {
    const N = this.N; const s = this.nearestFree(this.cell(from.x, from.z)); const g = this.nearestFree(this.cell(to.x, to.z));
    if (s < 0 || g < 0) return [];
    const st = ++this.pstamp; const heap: number[] = []; const f: number[] = [];
    const push = (c: number, fc: number) => { heap.push(c); f.push(fc); let i = heap.length - 1; while (i > 0) { const p = (i - 1) >> 1; if (f[p] <= f[i]) break; [heap[p], heap[i]] = [heap[i], heap[p]]; [f[p], f[i]] = [f[i], f[p]]; i = p; } };
    const pop = () => { const top = heap[0]; const lc = heap.pop()!, lf = f.pop()!; if (heap.length) { heap[0] = lc; f[0] = lf; let i = 0; for (;;) { const l = 2 * i + 1, r = l + 1; let m = i; if (l < heap.length && f[l] < f[m]) m = l; if (r < heap.length && f[r] < f[m]) m = r; if (m === i) break; [heap[m], heap[i]] = [heap[i], heap[m]]; [f[m], f[i]] = [f[i], f[m]]; i = m; } } return top; };
    const gx = g % N, gz = Math.floor(g / N);
    const hfn = (c: number) => { const dx = Math.abs(c % N - gx), dz = Math.abs(Math.floor(c / N) - gz); return (Math.max(dx, dz) + 0.414 * Math.min(dx, dz)) * 1.15; };
    this.seen[s] = st; this.g[s] = 0; this.from[s] = -1; push(s, hfn(s));
    let iter = 0, found = false, bestC = s, bestH = Infinity;
    while (heap.length && iter++ < 14000) {
      const c = pop(); if (this.closed[c] === st) continue; this.closed[c] = st;
      if (c === g) { found = true; break; }
      const hh = hfn(c); if (hh < bestH) { bestH = hh; bestC = c; }
      const ci = c % N, cj = Math.floor(c / N);
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        if (!di && !dj) continue; const a = ci + di, b = cj + dj; if (a < 0 || b < 0 || a >= N || b >= N) continue;
        const n = b * N + a; if (this.blocked[n] || this.closed[n] === st) continue;
        if (di && dj && (this.blocked[cj * N + a] || this.blocked[b * N + ci])) continue;
        const ng = this.g[c] + (di && dj ? 1.414 : 1);
        if (this.seen[n] !== st || ng < this.g[n]) { this.seen[n] = st; this.g[n] = ng; this.from[n] = c; push(n, ng + hfn(n)); }
      }
    }
    const end = found ? g : bestC;
    const cells: number[] = []; for (let c = end; c !== -1; c = this.from[c]) cells.push(c);
    cells.reverse();
    const pts = cells.map(c => this.center(c)); const out: THREE.Vector3[] = []; let cur = from.clone(); let i = 0;
    while (i < pts.length - 1) { let j = Math.min(pts.length - 1, i + 16); while (j > i + 1 && !this.gridLos(cur, pts[j])) j--; out.push(pts[j]); cur = pts[j]; i = j; }
    if (!out.length && pts.length) out.push(pts[pts.length - 1]);
    return out;
  }
  randomFree() {
    for (let t = 0; t < 200; t++) { const c = Math.floor(this.rng() * this.N * this.N); if (this.clear(c)) return this.center(c); }
    return new THREE.Vector3();
  }

  placeSpots() {
    const freeAt = (x: number, z: number) => { const c = this.nearestFree(this.cell(x, z)); return c >= 0 && this.clear(c) ? this.center(c) : null; };
    const H = this.H;
    for (let k = 0; k < 28; k++) {
      const a = (k / 28) * Math.PI * 2; const rr = H * (k % 2 ? 0.75 : 0.45);
      for (let t = 0; t < 30; t++) { const p = freeAt(Math.cos(a) * rr + this.r(-10, 10), Math.sin(a) * rr + this.r(-10, 10)); if (p && !this.spawns.some(s => s.distanceTo(p) < 8)) { this.spawns.push(p); break; } }
    }
    const want = Math.round(this.map.size / 7);
    for (let t = 0; t < 6000 && this.spots.filter(s => s.reach).length < want; t++) {
      const p = freeAt(this.r(-H + 6, H - 6), this.r(-H + 6, H - 6)); if (!p) continue;
      if (this.spots.some(s => s.pos.distanceTo(p) < 11) || this.spawns.some(s => s.distanceTo(p) < 4)) continue;
      this.spots.push({ pos: p, reach: true });
    }
  }

  // ------------------------------------------------------------ meshes
  async build(assets: Assets, quality: string) {
    const t = this.map.tex; const hq = quality !== 'low';
    const [wall, floor, roof, rock, metal, wood, ground] = await Promise.all([
      assets.material(t.wall), assets.material(t.floor), assets.material(t.roof), assets.material(t.rock, { normal: 1.6 }), assets.material(t.metal, { metal: 0.6, rough: 0.9 }),
      assets.material(t.wood), assets.material(t.ground, { normal: 1.3 }),
    ]);
    const mats: Record<string, THREE.Material> = { wall, floor, roof, rock, cliff: rock, metal, wood };
    const tiles: Record<string, number> = { wall: 3, floor: 3, roof: 3, rock: 5, cliff: 7, metal: 2.5, wood: 2, container: 3 };
    const contMat = await assets.material('corrugated_iron_02', { metal: 0.5, rough: 0.85 });
    const buckets = new Map<string, THREE.BufferGeometry[]>();
    const CH = 48;
    for (const b of this.boxes) {
      if (b.mat === 'invisible') continue;
      const kind = b.mat.startsWith('container') ? b.mat : b.mat;
      const g = this.boxGeo(b, b.mat.startsWith('container') ? tiles.container : tiles[b.mat] ?? 3, (b.mat === 'rock' || b.mat === 'cliff') && hq);
      const key = `${kind}|${Math.floor((b.minX + b.maxX) / 2 / CH)}|${Math.floor((b.minZ + b.maxZ) / 2 / CH)}`;
      let l = buckets.get(key); if (!l) { l = []; buckets.set(key, l); } l.push(g);
    }
    const contMats = new Map<string, THREE.Material>();
    for (const [key, geos] of buckets) {
      const kind = key.split('|')[0]; let mat = mats[kind];
      if (kind.startsWith('container')) { mat = contMats.get(kind); if (!mat) { mat = contMat.clone(); mat.color = new THREE.Color(Number(kind.split(':')[1])); contMats.set(kind, mat); } }
      const merged = mergeGeometries(geos); geos.forEach(g => g.dispose());
      const mesh = new THREE.Mesh(merged, mat); mesh.castShadow = true; mesh.receiveShadow = true; this.group.add(mesh);
    }
    // Ground
    const S = this.map.size + (this.map.indoor ? 10 : 120); const gg = new THREE.PlaneGeometry(S, S, 1, 1).rotateX(-Math.PI / 2); const uv = gg.attributes.uv;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * S / 5, uv.getY(i) * S / 5);
    const gm = new THREE.Mesh(gg, ground); gm.receiveShadow = true; this.group.add(gm);
    if (!this.map.indoor) this.backdrop(rock);
    // Lava
    if (this.hazards.length) {
      const lt = await assets.texture('volcanic_rock_tiles_diff', true);
      const lavaMat = new THREE.MeshStandardMaterial({ color: 0x220800, emissive: 0xff4a10, emissiveIntensity: 2.2, emissiveMap: lt, roughness: 0.5 });
      this.lavaMats.push(lavaMat);
      for (const h of this.hazards) {
        const w = h.maxX - h.minX, d = h.maxZ - h.minZ; const pg = new THREE.PlaneGeometry(w, d).rotateX(-Math.PI / 2); const u = pg.attributes.uv;
        for (let i = 0; i < u.count; i++) u.setXY(i, u.getX(i) * w / 4, u.getY(i) * d / 4);
        const pm = new THREE.Mesh(pg, lavaMat); pm.position.set((h.minX + h.maxX) / 2, 0.04, (h.minZ + h.maxZ) / 2); this.group.add(pm);
      }
    }
    // Models (props, rocks), instanced, with colliders added from their real sizes
    const extra: Box[] = [];
    await Promise.all([...this.props.entries()].map(async ([id, list]) => {
      const m = await assets.model(id).catch(() => null); if (!m) return;
      // Normalise: crates & boxes to ~size given as s metres on the longest side
      const longest = Math.max(m.size.x, m.size.z, 0.01);
      const norm = id === 'rock_face_01' ? 1.6 : id === 'namaqualand_boulder_02' ? 1.4 : id === 'covered_car' ? 1 : id === 'steel_frame_shelves_01' ? 1 : id.includes('crate') ? 0.8 / longest : id === 'street_lamp_01' || id === 'flood_lights' ? 1 : 1;
      const placed = list.map(l => ({ x: l.x, y: l.y, z: l.z, r: l.r, s: l.s * norm }));
      for (const p of instanceModel(m, placed, true)) this.group.add(p);
      list.forEach((l, i) => {
        const s = placed[i].s; const c = Math.abs(Math.cos(l.r)), sn = Math.abs(Math.sin(l.r));
        const w = (m.size.x * c + m.size.z * sn) * s, d = (m.size.x * sn + m.size.z * c) * s, h = m.size.y * s;
        if (h > 0.45 && w > 0.3) extra.push({ minX: l.x - w * 0.42, maxX: l.x + w * 0.42, minZ: l.z - d * 0.42, maxZ: l.z + d * 0.42, minY: l.y, maxY: l.y + h * 0.92, mat: 'invisible' });
      });
    }));
    for (const b of extra) { this.boxes.push(b); }
    if (extra.length) { this.marks = new Uint32Array(this.boxes.length + 8); for (let i = this.boxes.length - extra.length; i < this.boxes.length; i++) this.index(i); this.buildGrid(); }
    // Trees and shrubs
    if (this.trees.length) this.buildTrees(wood);
    if (this.shrubs.length) { const m = await assets.model('shrub_01').catch(() => null); if (m) for (const p of instanceModel(m, this.shrubs.map(s => ({ ...s, s: s.s * 0.9 })), false)) this.group.add(p); }
    // Lamp fixtures
    const hang = this.lamps.filter(l => l.model === 'hanging_industrial_lamp');
    if (hang.length) { const m = await assets.model('hanging_industrial_lamp').catch(() => null); if (m) for (const p of instanceModel(m, hang.map(l => ({ x: l.pos.x, y: l.pos.y - 0.2, z: l.pos.z, r: 0, s: 1 })), false)) this.group.add(p); }
    const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.16, 12, 8), new THREE.MeshBasicMaterial({ color: new THREE.Color(this.map.light.lamp).multiplyScalar(3), toneMapped: false }), this.lamps.length);
    const o = new THREE.Object3D(); this.lamps.forEach((l, i) => { o.position.copy(l.pos); o.updateMatrix(); bulbs.setMatrixAt(i, o.matrix); bulbs.setColorAt(i, new THREE.Color(l.color).multiplyScalar(3)); });
    this.group.add(bulbs);
    this.buildPads();
  }
  backdrop(rock: THREE.Material) {
    // Distant mountains beyond the cliffs, so the horizon is never a flat edge
    const g = new THREE.CylinderGeometry(this.H * 2.6, this.H * 3.2, 60, 96, 6, true); const p = g.attributes.position; const seed = this.map.seed;
    for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); const a = Math.atan2(z, x); const n = vnoise(Math.cos(a) * 4, y * 0.02, Math.sin(a) * 4, seed) * 0.5 + vnoise(Math.cos(a) * 11, y * 0.05, Math.sin(a) * 11, seed + 7) * 0.25; p.setY(i, y < 0 ? y : y * (1 + n * 1.4)); }
    g.translate(0, 18, 0); g.computeVertexNormals(); const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * 60, uv.getY(i) * 4);
    const mesh = new THREE.Mesh(g, (rock as any).clone()); (mesh.material as any).side = THREE.BackSide; (mesh.material as any).color = new THREE.Color(0x8a8a8a); this.group.add(mesh);
  }
  buildTrees(wood: THREE.Material) {
    const trunk = new THREE.CylinderGeometry(0.16, 0.36, 7, 8, 4).translate(0, 3.5, 0);
    const parts: THREE.BufferGeometry[] = [];
    for (let k = 0; k < 5; k++) { const r = 2.6 - k * 0.45, h = 2.8 - k * 0.2; const c = new THREE.ConeGeometry(r, h, 14, 3, true).translate(0, 2.6 + k * 1.25 + h / 2, 0); parts.push(c); }
    const leaf = mergeGeometries(parts); const p = leaf.attributes.position; const col = new Float32Array(p.count * 3);
    const base = new THREE.Color(this.map.id === 'depot' ? 0x2b3d2c : this.map.id === 'monastery' ? 0x1e2e22 : 0x2a4022);
    for (let i = 0; i < p.count; i++) {
      const x = p.getX(i), y = p.getY(i), z = p.getZ(i); const n = vnoise(x * 1.7, y * 1.7, z * 1.7, 3);
      const r = Math.hypot(x, z); if (r > 0.1) { p.setX(i, x * (1 + n * 0.25)); p.setZ(i, z * (1 + n * 0.25)); } p.setY(i, y - r * 0.18 + n * 0.15);
      const c = base.clone().multiplyScalar(0.75 + 0.5 * Math.max(0, n) + (y / 9) * 0.3); if (this.map.id === 'depot' && y > 3 && n > 0.1) c.lerp(new THREE.Color(0xe8eef4), 0.75);
      col.set([c.r, c.g, c.b], i * 3);
    }
    leaf.setAttribute('color', new THREE.BufferAttribute(col, 3)); leaf.computeVertexNormals();
    const leafMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.92, side: THREE.DoubleSide });
    const bark = (wood as any).clone(); bark.color = new THREE.Color(0x6a5040);
    const ti = new THREE.InstancedMesh(trunk, bark, this.trees.length), li = new THREE.InstancedMesh(leaf, leafMat, this.trees.length); const o = new THREE.Object3D();
    this.trees.forEach((t, i) => { o.position.set(t.x, 0, t.z); o.rotation.set(0, t.r, 0); o.scale.setScalar(t.s); o.updateMatrix(); ti.setMatrixAt(i, o.matrix); li.setMatrixAt(i, o.matrix); });
    ti.castShadow = li.castShadow = true; ti.receiveShadow = li.receiveShadow = true; ti.computeBoundingSphere(); li.computeBoundingSphere(); this.group.add(ti, li);
  }
  buildPads() {
    const baseMat = new THREE.MeshStandardMaterial({ color: 0x2a2e33, metalness: 0.85, roughness: 0.35 });
    for (const pd of this.pads) {
      const g = new THREE.Group(); g.position.copy(pd.pos);
      const base = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.4, 0.22, 32), baseMat); base.position.y = 0.11; base.receiveShadow = true;
      const ring = new THREE.Mesh(new THREE.TorusGeometry(0.95, 0.06, 8, 40).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(0x22d3ee).multiplyScalar(3), toneMapped: false })); ring.position.y = 0.24;
      const core = new THREE.Mesh(new THREE.CircleGeometry(0.85, 32).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: new THREE.Color(0x0ea5e9).multiplyScalar(1.4), toneMapped: false, transparent: true, opacity: 0.6 })); core.position.y = 0.23;
      g.add(base, ring, core); this.group.add(g); this.animated.push({ obj: ring, spin: 0 }); this.lamp(pd.pos.x, pd.pos.y + 0.8, pd.pos.z, 0.8, undefined, 0x22d3ee);
    }
    for (const pt of this.ports) for (const at of [pt.a, pt.b]) {
      const g = new THREE.Group(); g.position.copy(at);
      const frame = new THREE.Mesh(new THREE.TorusGeometry(1.35, 0.14, 12, 48), new THREE.MeshStandardMaterial({ color: 0x1b1d21, metalness: 0.9, roughness: 0.3 })); frame.position.y = 1.5;
      const glow = new THREE.Mesh(new THREE.TorusGeometry(1.2, 0.05, 8, 48), new THREE.MeshBasicMaterial({ color: new THREE.Color(pt.color).multiplyScalar(3), toneMapped: false })); glow.position.y = 1.5;
      const veil = new THREE.Mesh(new THREE.CircleGeometry(1.2, 40), new THREE.MeshBasicMaterial({ color: new THREE.Color(pt.color).multiplyScalar(1.2), transparent: true, opacity: 0.35, side: THREE.DoubleSide, toneMapped: false, depthWrite: false })); veil.position.y = 1.5;
      g.add(frame, glow, veil); g.rotation.y = Math.atan2(-at.x, -at.z); this.group.add(g); this.animated.push({ obj: veil, spin: 2 });
      this.lamp(at.x, 1.6, at.z, 1, undefined, pt.color);
    }
  }
  /** Box with world-scaled UVs; rock gets subdivided and displaced by noise so it reads as natural stone. */
  boxGeo(b: Box, tile: number, displace: boolean) {
    const w = b.maxX - b.minX, h = b.maxY - b.minY, d = b.maxZ - b.minZ;
    const seg = (v: number) => (displace ? Math.max(1, Math.min(18, Math.ceil(v / 1.8))) : 1);
    const g = new THREE.BoxGeometry(w, h, d, seg(w), seg(h), seg(d)); const uv = g.attributes.uv; const pos = g.attributes.position;
    const groups = g.groups;
    for (let f = 0; f < 6; f++) {
      const [su, sv] = f < 2 ? [d, h] : f < 4 ? [w, d] : [w, h]; const gr = groups[f];
      const idx = g.index!; const seen = new Set<number>();
      for (let k = gr.start; k < gr.start + gr.count; k++) { const i = idx.getX(k); if (seen.has(i)) continue; seen.add(i); uv.setXY(i, uv.getX(i) * su / tile, uv.getY(i) * sv / tile); }
    }
    g.translate((b.minX + b.maxX) / 2, (b.minY + b.maxY) / 2, (b.minZ + b.maxZ) / 2);
    if (displace) {
      const amp = Math.min(0.9, 0.18 * Math.min(w, h, d) + 0.2); const s = this.map.seed;
      for (let i = 0; i < pos.count; i++) {
        const x = pos.getX(i), y = pos.getY(i), z = pos.getZ(i); if (y < 0.05) continue;
        const k = 0.35; pos.setXYZ(i, x + vnoise(x * k, y * k, z * k, s) * amp, y + vnoise(x * k + 31, y * k, z * k, s) * amp * 0.6, z + vnoise(x * k, y * k + 17, z * k, s) * amp);
      }
      g.computeVertexNormals();
    }
    g.clearGroups();
    return g.toNonIndexed();
  }
  /** Top-down plan for the minimap. */
  minimap(px = 512) {
    const c = document.createElement('canvas'); c.width = c.height = px; const ctx = c.getContext('2d')!; const k = px / (this.map.size + 8);
    ctx.fillStyle = this.map.indoor ? '#0c0d10' : '#1c2018'; ctx.fillRect(0, 0, px, px);
    const X = (x: number) => (x + this.H + 4) * k;
    if (this.map.indoor) { ctx.fillStyle = '#23262c'; for (const r of this.rooms) ctx.fillRect(X(r.x0), X(r.z0), (r.x1 - r.x0) * k, (r.z1 - r.z0) * k); }
    for (const h of this.hazards) { ctx.fillStyle = '#ff5a1a'; ctx.fillRect(X(h.minX), X(h.minZ), (h.maxX - h.minX) * k, (h.maxZ - h.minZ) * k); }
    const sorted = this.boxes.filter(b => b.mat !== 'roof' || !this.map.indoor).filter(b => b.maxY > 0.5).sort((a, b) => a.maxY - b.maxY);
    for (const b of sorted) {
      if (this.map.indoor && b.mat === 'roof') continue;
      const l = Math.min(80, 30 + b.maxY * 3.2); const cont = b.mat.startsWith('container');
      ctx.fillStyle = b.mat === 'invisible' ? `hsl(30 8% ${l * 0.8}%)` : cont ? `hsl(20 30% ${l * 0.8}%)` : b.mat === 'cliff' ? `hsl(30 6% ${l * 0.7}%)` : `hsl(35 10% ${l}%)`;
      ctx.fillRect(X(b.minX), X(b.minZ), Math.max(1, (b.maxX - b.minX) * k), Math.max(1, (b.maxZ - b.minZ) * k));
    }
    for (const t of this.trees) { ctx.fillStyle = '#2f4a2a'; ctx.beginPath(); ctx.arc(X(t.x), X(t.z), 2.2 * k * t.s + 1, 0, 6.28); ctx.fill(); }
    for (const p of this.pads) { ctx.fillStyle = '#22d3ee'; ctx.beginPath(); ctx.arc(X(p.pos.x), X(p.pos.z), 3, 0, 6.28); ctx.fill(); }
    for (const p of this.ports) for (const at of [p.a, p.b]) { ctx.strokeStyle = '#' + p.color.toString(16).padStart(6, '0'); ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(X(at.x), X(at.z), 4, 0, 6.28); ctx.stroke(); }
    return { canvas: c, scale: k, offset: this.H + 4 };
  }
}
