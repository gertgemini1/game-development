// @ts-nocheck — pooled visual effects
import * as THREE from 'three';

function radial(stops: [number, string][], size = 128) {
  const c = document.createElement('canvas'); c.width = c.height = size; const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2); for (const [o, col] of stops) g.addColorStop(o, col);
  ctx.fillStyle = g; ctx.fillRect(0, 0, size, size); const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function smokeTex() {
  const c = document.createElement('canvas'); c.width = c.height = 128; const ctx = c.getContext('2d')!;
  for (let k = 0; k < 14; k++) { const x = 34 + Math.random() * 60, y = 34 + Math.random() * 60, r = 18 + Math.random() * 26; const g = ctx.createRadialGradient(x, y, 0, x, y, r); g.addColorStop(0, 'rgba(255,255,255,0.18)'); g.addColorStop(1, 'rgba(255,255,255,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, 128, 128); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
export const flashTex = () => radial([[0, 'rgba(255,255,245,1)'], [0.2, 'rgba(255,220,140,0.95)'], [0.55, 'rgba(255,120,30,0.35)'], [1, 'rgba(255,60,0,0)']]);

interface Sp { s: THREE.Sprite; t: number; life: number; size: number; grow: number; vy: number; alpha: number; vel?: THREE.Vector3 }

/** Sprites (fire, smoke, sparks), tracer lines and impact decals, all pooled. */
export class Effects {
  group = new THREE.Group(); fire = flashTex(); smoke = smokeTex(); spark = radial([[0, 'rgba(255,255,255,1)'], [0.3, 'rgba(255,230,160,0.8)'], [1, 'rgba(255,160,40,0)']], 64);
  sprites: Sp[] = []; pool: THREE.Sprite[] = []; tracers: { line: THREE.Mesh; t: number; life: number }[] = []; tracerPool: THREE.Mesh[] = [];
  tracerGeo = new THREE.CylinderGeometry(1, 1, 1, 6, 1, true).rotateX(Math.PI / 2).translate(0, 0, 0.5);
  decals: THREE.InstancedMesh; decalN = 0; light = new THREE.PointLight(0xffa050, 0, 26, 2); lightT = 0;
  constructor(scene: THREE.Scene) {
    scene.add(this.group, this.light);
    const dm = new THREE.MeshBasicMaterial({ map: radial([[0, 'rgba(10,8,6,0.95)'], [0.35, 'rgba(20,16,12,0.7)'], [1, 'rgba(20,16,12,0)']], 64), transparent: true, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -4 });
    this.decals = new THREE.InstancedMesh(new THREE.PlaneGeometry(1, 1), dm, 400); this.decals.count = 0; this.decals.frustumCulled = false; this.group.add(this.decals);
  }
  private sprite(map: THREE.Texture, additive: boolean) {
    const s = this.pool.pop() ?? new THREE.Sprite(new THREE.SpriteMaterial({ transparent: true, depthWrite: false }));
    const m = s.material; m.map = map; m.blending = additive ? THREE.AdditiveBlending : THREE.NormalBlending; m.toneMapped = !additive; m.needsUpdate = true; m.rotation = Math.random() * 6.28;
    this.group.add(s); return s;
  }
  puff(at: THREE.Vector3, color: number | THREE.Color, size: number, life: number, opts: { additive?: boolean; grow?: number; vy?: number; alpha?: number; smoke?: boolean; vel?: THREE.Vector3 } = {}) {
    if (this.sprites.length > 260) this.kill(0);
    const s = this.sprite(opts.smoke ? this.smoke : opts.additive === false ? this.smoke : this.fire, opts.additive ?? true);
    s.material.color.set(color); if (opts.additive ?? true) s.material.color.multiplyScalar(2.2);
    s.position.copy(at); s.scale.setScalar(size);
    this.sprites.push({ s, t: 0, life, size, grow: opts.grow ?? 1, vy: opts.vy ?? 0, alpha: opts.alpha ?? 1, vel: opts.vel });
  }
  kill(i: number) { const p = this.sprites[i]; this.group.remove(p.s); this.pool.push(p.s); this.sprites.splice(i, 1); }
  explosion(at: THREE.Vector3, radius: number, color = 0xffa040) {
    this.puff(at, 0xffffff, radius * 0.9, 0.12, { grow: 2 });
    this.puff(at, color, radius * 1.6, 0.45, { grow: 1.4 });
    for (let k = 0; k < 8; k++) this.puff(at.clone().add(new THREE.Vector3((Math.random() - 0.5) * radius, Math.random() * radius * 0.6, (Math.random() - 0.5) * radius)), 0x3a3632, radius * 1.4, 1.6 + Math.random(), { smoke: true, additive: false, grow: 2.2, vy: 1.2, alpha: 0.85 });
    for (let k = 0; k < 18; k++) this.puff(at, 0xffc070, 0.18, 0.6, { grow: 0.2, vel: new THREE.Vector3((Math.random() - 0.5) * 22, Math.random() * 14, (Math.random() - 0.5) * 22) });
    this.light.position.copy(at).y += 1; this.light.color.set(color); this.light.intensity = 90 * Math.min(2, radius / 3); this.lightT = 0.35;
  }
  impact(at: THREE.Vector3, normal: THREE.Vector3 | null, color: number, scale = 1) {
    this.puff(at, color, 0.35 * scale, 0.09, { grow: 1.6 });
    this.puff(at, 0x6a645c, 0.5 * scale, 0.7, { smoke: true, additive: false, grow: 2, vy: 0.4, alpha: 0.6 });
    for (let k = 0; k < 4; k++) this.puff(at, 0xffd080, 0.06, 0.35, { grow: 0.3, vel: new THREE.Vector3((Math.random() - 0.5) * 8 + (normal?.x ?? 0) * 4, Math.random() * 6, (Math.random() - 0.5) * 8 + (normal?.z ?? 0) * 4) });
    if (normal) this.decal(at, normal, 0.14 * scale);
  }
  blood(at: THREE.Vector3, amount = 1) {
    for (let k = 0; k < 3 * amount; k++) this.puff(at.clone().add(new THREE.Vector3((Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 0.3, (Math.random() - 0.5) * 0.3)), 0x5a0808, 0.4, 0.5, { additive: false, grow: 1.8, vy: -0.6, alpha: 0.85 });
  }
  private dq = new THREE.Quaternion(); private dm = new THREE.Matrix4(); private dz = new THREE.Vector3(0, 0, 1);
  decal(at: THREE.Vector3, n: THREE.Vector3, size: number) {
    this.dq.setFromUnitVectors(this.dz, n); this.dm.compose(at.clone().addScaledVector(n, 0.01), this.dq, new THREE.Vector3(size, size, size));
    const i = this.decalN++ % 400; this.decals.setMatrixAt(i, this.dm); this.decals.count = Math.min(400, this.decalN); this.decals.instanceMatrix.needsUpdate = true;
  }
  tracer(from: THREE.Vector3, to: THREE.Vector3, color: number | string, width = 0.012, life = 0.07) {
    let m = this.tracerPool.pop();
    if (!m) m = new THREE.Mesh(this.tracerGeo, new THREE.MeshBasicMaterial({ transparent: true, blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false }));
    m.material.color.set(color).multiplyScalar(3); m.material.opacity = 1;
    const len = from.distanceTo(to); m.position.copy(from); m.lookAt(to); m.scale.set(width, width, len);
    this.group.add(m); this.tracers.push({ line: m, t: 0, life });
  }
  update(dt: number) {
    for (let i = this.sprites.length - 1; i >= 0; i--) {
      const p = this.sprites[i]; p.t += dt; const k = p.t / p.life;
      if (k >= 1) { this.kill(i); continue; }
      p.s.material.opacity = (1 - k) * p.alpha; p.s.scale.setScalar(p.size * (0.4 + k * p.grow));
      if (p.vel) { p.vel.y -= 22 * dt; p.s.position.addScaledVector(p.vel, dt); } else p.s.position.y += p.vy * dt;
    }
    for (let i = this.tracers.length - 1; i >= 0; i--) {
      const t = this.tracers[i]; t.t += dt; if (t.t >= t.life) { this.group.remove(t.line); this.tracerPool.push(t.line); this.tracers.splice(i, 1); continue; }
      t.line.material.opacity = 1 - t.t / t.life;
    }
    if (this.lightT > 0) { this.lightT -= dt; this.light.intensity *= Math.pow(0.004, dt); } else this.light.intensity = 0;
  }
}
