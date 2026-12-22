// @ts-nocheck — game runtime (three.js + DOM input)
import * as THREE from 'three';
import { HDRLoader } from 'three/examples/jsm/loaders/HDRLoader.js';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { SMAAPass } from 'three/examples/jsm/postprocessing/SMAAPass.js';
import { WEAPONS, SIDEARM, type Weapon } from './weapons';
import { mapById } from './maps';
import { Level, rayBox, STEP } from './level';
import { Assets } from './assets';
import { HEROES, makeCharacter } from './characters';
import { buildGun } from './gunModels';
import { Effects } from './fx';
import { audio } from './audio';

export type Quality = 'ultra' | 'high' | 'medium' | 'low';
export interface BotConfig { name: string; hero: number; skill: number }
export interface MatchConfig { mapId: string; bots: BotConfig[]; fragLimit: number; timeLimit: number; hero: number; callsign: string; primary: number; quality: Quality; sens: number; fov: number }
export interface ScoreRow { name: string; frags: number; deaths: number; you: boolean; color: string; skill: number }
export interface Hud {
  hp: number; armor: number; weapon: string; cls: string; color: string; mag: number; reserve: number; reload: number; slots: { id: number; name: string; active: boolean }[];
  frags: number; place: number; players: number; leader: string; leaderFrags: number; fragLimit: number; timeLeft: number; quad: number; haste: number;
  dead: number; killer: string; hurt: number; hurtDir: number | null; hitAt: number; killAt: number; head: boolean; zoom: boolean; scoped: boolean; countdown: number; spread: number; dash: number; streak: number; sprint: boolean;
}
export interface FeedItem { id: number; killer: string; victim: string; weapon: string; you: 'killer' | 'victim' | null; head: boolean }
export type ArenaEvent =
  | { type: 'loading'; progress: number; label: string } | { type: 'ready' } | { type: 'hud'; hud: Hud } | { type: 'feed'; item: FeedItem }
  | { type: 'toast'; text: string; tone: 'good' | 'bad' | 'info' } | { type: 'lock'; locked: boolean } | { type: 'score'; rows: ScoreRow[] }
  | { type: 'end'; rows: ScoreRow[]; place: number; players: number; you: ScoreRow; bestStreak: number; skill: number; map: string };

const GRAV = 24, JUMP = 8.4, JUMP2 = 7.8, RESPAWN = 3, EYE = 1.62, R = 0.4, HGT = 1.8;
const SKILL = {
  react: [0.8, 0.52, 0.36, 0.24, 0.15], err: [0.13, 0.085, 0.055, 0.032, 0.018], turn: [3, 4.6, 6.5, 9, 12], lead: [0.15, 0.45, 0.75, 0.92, 1],
  jump: [0.03, 0.08, 0.15, 0.25, 0.32], dodge: [0.2, 0.5, 0.9, 1.3, 1.7], speed: [0.85, 0.93, 1, 1.04, 1.08], dmg: [0.65, 0.85, 1, 1.05, 1.12], tier: [1, 2, 3, 4, 5],
};
type Kind = 'health' | 'mega' | 'armor' | 'ammo' | 'weapon' | 'quad' | 'haste';
const PICK: Record<Kind, { model: string; size: number; color: number; respawn: number; label: string }> = {
  health: { model: 'medical_box', size: 0.6, color: 0x4ade80, respawn: 20, label: '+25 Health' }, mega: { model: 'medical_box', size: 0.95, color: 0x38bdf8, respawn: 45, label: 'MEGA HEALTH' },
  armor: { model: 'old_gas_mask', size: 0.55, color: 0xfacc15, respawn: 25, label: '+50 Armor' }, ammo: { model: 'ammo_box', size: 0.5, color: 0xf59e0b, respawn: 18, label: 'Ammo' },
  weapon: { model: 'wooden_military_crate', size: 1.1, color: 0xffffff, respawn: 25, label: 'Weapon' }, quad: { model: 'vintage_spacecraft_instrument', size: 0.6, color: 0xc084fc, respawn: 70, label: 'QUAD DAMAGE' },
  haste: { model: 'signal_flashlight', size: 0.45, color: 0x22d3ee, respawn: 45, label: 'ADRENALINE' },
};
const _a = new THREE.Vector3(), _b = new THREE.Vector3(), _c = new THREE.Vector3(), _d = new THREE.Vector3();
const wrap = (a: number) => ((a + Math.PI) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2) - Math.PI;

export class Arena {
  renderer; scene = new THREE.Scene(); camera; vmScene = new THREE.Scene(); vmCam; composer; bloom; sun; hemi; level; map; assets: Assets; fx: Effects;
  bodies: any[] = []; player: any; shots: any[] = []; pickups: any[] = []; guns = new Map<number, Promise<any>>(); vm: any = null; vmId = -1;
  keys: Record<string, boolean> = {}; firing = false; fireEdge = false; active = false; fallback = false; ended = false; started = false; raf = 0; clock = new THREE.Timer();
  time = 0; countdown = 3; timeLeft: number; hudT = 0; scoreT = 0; mapT = 0; lightT = 0; hurt = 0; hurtDir = null; hitAt = 0; killAt = 0; headHit = false; shake = 0; recoil = 0; bob = 0; sway = new THREE.Vector2();
  zoom = false; switchT = 0; cleanup: (() => void)[] = []; lightPool: THREE.PointLight[] = []; weather: any = null; minimap: any = null; mapCanvas: HTMLCanvasElement | null = null;
  feedId = 0; scoreboard = false; projGeo = new THREE.SphereGeometry(1, 12, 10); projMats = new Map<string, THREE.Material>(); pickupGroups = new Map<string, any>();

  constructor(public canvas: HTMLCanvasElement, public cfg: MatchConfig, public emit: (e: ArenaEvent) => void) {
    this.map = mapById(cfg.mapId); this.timeLeft = cfg.timeLimit;
    const q = cfg.quality; const L = this.map.light;
    const r = (this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false }));
    r.setPixelRatio(Math.min(devicePixelRatio, q === 'ultra' ? 1.5 : q === 'high' ? 1.25 : q === 'medium' ? 1 : 0.8)); r.setSize(innerWidth, innerHeight, false);
    r.shadowMap.enabled = q !== 'low' || !this.map.indoor; r.shadowMap.type = q === 'ultra' ? THREE.PCFSoftShadowMap : THREE.PCFShadowMap;
    r.toneMapping = THREE.AgXToneMapping; r.toneMappingExposure = L.exposure; this.assets = new Assets(r.capabilities.getMaxAnisotropy());
    this.camera = new THREE.PerspectiveCamera(cfg.fov, innerWidth / innerHeight, 0.05, 900); this.camera.rotation.order = 'YXZ';
    this.vmCam = new THREE.PerspectiveCamera(58, innerWidth / innerHeight, 0.01, 10); this.vmScene.add(this.vmCam);
    this.hemi = new THREE.HemisphereLight(L.sky, L.groundCol, L.hemi); this.scene.add(this.hemi, this.camera);
    this.vmScene.add(new THREE.HemisphereLight(L.sky, L.groundCol, 0.9));
    const vmKey = new THREE.DirectionalLight(this.map.indoor ? L.lamp : L.sun, this.map.indoor ? 1.6 : 1.4 + L.sunI * 0.3); vmKey.position.set(0.6, 1, 0.4); this.vmCam.add(vmKey);
    if (!this.map.indoor) {
      this.sun = new THREE.DirectionalLight(L.sun, L.sunI); this.sun.castShadow = true; const sz = q === 'ultra' ? 4096 : q === 'low' ? 1024 : 2048;
      this.sun.shadow.mapSize.set(sz, sz); Object.assign(this.sun.shadow.camera, { near: 1, far: 420, left: -75, right: 75, top: 75, bottom: -75 });
      this.sun.shadow.bias = -0.0004; this.sun.shadow.normalBias = 0.05; this.scene.add(this.sun, this.sun.target);
    }
    for (let k = 0; k < (this.map.indoor ? 14 : 8); k++) { const l = new THREE.PointLight(L.lamp, 0, this.map.indoor ? 30 : 20, 1.6); this.lightPool.push(l); this.scene.add(l); }
    this.scene.fog = new THREE.FogExp2(L.fog, L.fogD);
    this.fx = new Effects(this.scene);
    const rt = new THREE.WebGLRenderTarget(innerWidth, innerHeight, { type: THREE.HalfFloatType, samples: q === 'ultra' || q === 'high' ? 4 : 0 });
    this.composer = new EffectComposer(r, rt);
    this.composer.addPass(new RenderPass(this.scene, this.camera));
    const vmPass = new RenderPass(this.vmScene, this.vmCam); vmPass.clear = false; vmPass.clearDepth = true; this.composer.addPass(vmPass);
    if (q !== 'low') { this.bloom = new UnrealBloomPass(new THREE.Vector2(innerWidth / 2, innerHeight / 2), 0.32, 0.45, 0.92); this.composer.addPass(this.bloom); }
    this.composer.addPass(new OutputPass());
    if (q === 'medium' || q === 'low') this.composer.addPass(new SMAAPass());
    this.bind();
  }

  // ================================================================ loading
  async load() {
    const step = (p: number, label: string) => this.emit({ type: 'loading', progress: p, label });
    step(0.03, 'Generating battlefield');
    await new Promise(r => setTimeout(r, 30));
    this.level = new Level(this.map);
    step(0.15, 'Streaming textures and models');
    const env = this.map.light.bg > 0 || !this.map.indoor ? new HDRLoader().loadAsync(`/assets/hdr/${this.map.hdr}.hdr`) : null;
    await this.level.build(this.assets, this.cfg.quality);
    this.scene.add(this.level.group);
    step(0.55, 'Lighting the sky');
    const hdr = await env;
    if (hdr) {
      hdr.mapping = THREE.EquirectangularReflectionMapping;
      const pm = new THREE.PMREMGenerator(this.renderer); const envMap = pm.fromEquirectangular(hdr).texture; pm.dispose();
      this.scene.environment = envMap; this.scene.environmentIntensity = this.map.light.env; this.vmScene.environment = envMap; this.vmScene.environmentIntensity = 0.8;
      if (!this.map.indoor) { this.scene.background = hdr; this.scene.backgroundIntensity = this.map.light.bg; this.scene.backgroundBlurriness = 0.02; }
      else hdr.dispose();
    }
    if (this.map.indoor) this.scene.background = new THREE.Color(this.map.light.fog);
    step(0.65, 'Deploying combatants');
    const roster = [{ name: this.cfg.callsign || 'You', hero: this.cfg.hero, skill: 2, isBot: false }, ...this.cfg.bots.map(b => ({ ...b, isBot: true }))];
    for (let i = 0; i < roster.length; i++) {
      const c = roster[i]; const b = this.makeBody(c.name, c.isBot, c.hero, c.skill); this.bodies.push(b);
      if (c.isBot) { b.char = await makeCharacter(this.assets, HEROES[c.hero % HEROES.length]); this.scene.add(b.char.root); }
      step(0.65 + 0.15 * (i / roster.length), 'Deploying combatants');
    }
    this.player = this.bodies[0];
    step(0.82, 'Arming everyone');
    await Promise.all(WEAPONS.map(w => this.gun(w.id)).slice(0, 0));
    await this.buildPickups();
    for (const b of this.bodies) { this.loadout(b); this.respawn(b, true); }
    await this.setViewWeapon(true);
    this.weather = this.makeWeather();
    const mm = this.level.minimap(512); this.mapCanvas = mm.canvas; this.minimap = mm;
    step(0.92, 'Compiling shaders');
    await this.renderer.compileAsync(this.scene, this.camera).catch(() => {});
    step(1, 'Ready'); this.emit({ type: 'ready' });
    audio.setMusic('battle');
    this.clock.update(); this.loop();
  }
  gun(id: number) { let p = this.guns.get(id); if (!p) { p = buildGun(this.assets, WEAPONS[id]); this.guns.set(id, p); } return p; }
  makeBody(name: string, isBot: boolean, hero: number, skill: number) {
    const h = HEROES[hero % HEROES.length];
    return { name, isBot, hero, skill, color: h.accent, pos: new THREE.Vector3(), vel: new THREE.Vector3(), yaw: 0, pitch: 0, hp: 100, armor: 0, inv: [], cur: 0, ammo: {},
      cool: 0, burst: 0, reloadT: 0, quad: 0, haste: 0, dead: 0, frags: 0, deaths: 0, streak: 0, bestStreak: 0, jumps: 0, ground: false, dashCd: 0, dashT: 0, slow: 0, burn: 0, burnBy: null,
      lastShot: -9, portCd: 0, padCd: 0, killer: '', char: null, gunObj: null, gunId: -1,
      ai: { think: 0, path: [], target: null, seenAt: -99, reactAt: 0, lastSeen: new THREE.Vector3(), strafe: 1, noise: new THREE.Vector2(), stuck: 0, lastPos: new THREE.Vector3(), goal: null, mode: 'roam', roam: null } };
  }
  loadout(b: any) {
    b.inv = []; b.ammo = {};
    if (b.isBot) {
      const tier = SKILL.tier[b.skill]; const pool = WEAPONS.filter(w => w.tier <= tier && w.tier >= Math.max(0, tier - 3) && w.fire !== 'beam' && w.id !== SIDEARM);
      this.give(b, pool[Math.floor(Math.random() * pool.length)].id); this.give(b, SIDEARM); b.cur = 0;
    } else { const p = this.cfg.primary; if (p !== SIDEARM) this.give(b, p); this.give(b, SIDEARM); b.cur = 0; }
  }
  give(b: any, id: number) {
    const w = WEAPONS[id];
    if (b.inv.includes(id)) { const a = b.ammo[id]; a.reserve = Math.min(w.reserve * 2, a.reserve + w.mag * 2); return false; }
    if (b.inv.length >= 6) { const drop = b.inv[b.cur] === SIDEARM ? (b.cur + 1) % b.inv.length : b.cur; const gone = b.inv[drop]; b.inv.splice(drop, 1); delete b.ammo[gone]; b.cur = Math.min(b.cur, b.inv.length - 1); }
    b.inv.push(id); b.ammo[id] = { mag: w.mag, reserve: w.reserve }; return true;
  }
  cw(b: any): Weapon { return WEAPONS[b.inv[b.cur] ?? SIDEARM]; }

  async buildPickups() {
    const L = this.level; const kinds: Kind[] = []; const special = L.spots.filter(s => s.special); const rest = L.spots.filter(s => !s.special);
    const cycle: Kind[] = ['weapon', 'health', 'ammo', 'armor', 'weapon', 'health', 'ammo', 'weapon', 'haste', 'health', 'armor', 'weapon', 'ammo'];
    const spots = [...special.slice(0, 14), ...rest.sort(() => Math.random() - 0.5).slice(0, 30)];
    spots.forEach((s, i) => { kinds.push(s.special === 'mega' ? 'mega' : s.special === 'quad' ? 'quad' : s.special ? (['weapon', 'armor', 'mega', 'weapon', 'ammo'] as Kind[])[i % 5] : cycle[i % cycle.length]); });
    const models = new Map<string, any>();
    await Promise.all([...new Set(kinds.map(k => PICK[k].model))].map(async m => models.set(m, await this.assets.group(m).catch(() => null))));
    const ring = new THREE.RingGeometry(0.55, 0.68, 40).rotateX(-Math.PI / 2);
    for (let i = 0; i < spots.length; i++) {
      const s = spots[i], kind = kinds[i], def = PICK[kind]; const g = new THREE.Group(); g.position.copy(s.pos);
      const src = models.get(def.model); const icon = new THREE.Group();
      if (src) { const m = src.clone(); const size = src.userData.size; const k = def.size / Math.max(size.x, size.y, size.z); m.scale.setScalar(k); m.position.y = 0; icon.add(m); }
      const halo = new THREE.Mesh(ring, new THREE.MeshBasicMaterial({ color: new THREE.Color(def.color).multiplyScalar(2), toneMapped: false, transparent: true, opacity: 0.7, depthWrite: false })); halo.position.y = 0.03;
      g.add(icon, halo); this.scene.add(g);
      const pk = { kind, pos: s.pos.clone(), reach: s.reach, g, icon, halo, active: true, timer: 0, weapon: -1, phase: i, wgun: null, special: !!s.special };
      if (kind === 'weapon') await this.rollWeapon(pk);
      this.pickups.push(pk);
    }
  }
  async rollWeapon(pk: any) {
    const r = Math.random(); const tier = pk.special ? 3 + Math.floor(r * 4) : Math.floor(Math.pow(r, 1.4) * 6);
    const pool = WEAPONS.filter(w => w.tier === tier && w.id !== SIDEARM); const w = pool[Math.floor(Math.random() * pool.length)] ?? WEAPONS[1];
    pk.weapon = w.id; if (pk.wgun) pk.icon.remove(pk.wgun);
    const gun = await this.gun(w.id); const c = gun.group.clone(); c.rotation.y = Math.PI / 2; c.position.y = 0.95; c.scale.setScalar(1.25); pk.wgun = c; pk.icon.add(c);
    pk.halo.material.color.set(w.color).multiplyScalar(2);
  }

  // ================================================================ input
  bind() {
    const on = (t: any, ev: string, fn: any, o?: any) => { t.addEventListener(ev, fn, o); this.cleanup.push(() => t.removeEventListener(ev, fn, o)); };
    on(document, 'pointerlockchange', () => { const locked = document.pointerLockElement === this.canvas; if (locked) { this.fallback = false; this.setActive(true); } else if (this.active && !this.fallback) this.setActive(false); });
    on(document, 'pointerlockerror', () => this.useFallback());
    on(window, 'mousemove', (e: MouseEvent) => {
      if (!this.active) return; const k = this.cfg.sens * (this.zoom ? this.cw(this.player).zoom : 1);
      this.player.yaw -= e.movementX * k; this.player.pitch = THREE.MathUtils.clamp(this.player.pitch - e.movementY * k, -1.5, 1.5);
      this.sway.x += e.movementX * 0.00006; this.sway.y += e.movementY * 0.00006;
    });
    on(window, 'mousedown', (e: MouseEvent) => {
      if (!this.active) return;
      if (e.button === 0) { this.firing = true; this.fireEdge = true; }
      if (e.button === 1) { e.preventDefault(); this.toggleZoom(); }
      if (e.button === 2) { e.preventDefault(); this.jump(this.player); }
    });
    on(window, 'mouseup', (e: MouseEvent) => { if (e.button === 0) this.firing = false; });
    on(window, 'auxclick', (e: Event) => e.preventDefault());
    on(window, 'contextmenu', (e: Event) => e.preventDefault());
    on(window, 'wheel', (e: WheelEvent) => { if (!this.active) return; this.cycle(this.player, e.deltaY > 0 ? 1 : -1); }, { passive: true });
    on(window, 'keydown', (e: KeyboardEvent) => {
      if (e.code === 'Tab') { e.preventDefault(); if (!this.scoreboard) { this.scoreboard = true; this.emitScore(); } return; }
      if (!this.active) return;
      if (e.code === 'Escape' && this.fallback) { this.setActive(false); return; }
      if (e.code === 'Space') { e.preventDefault(); if (!e.repeat) this.jump(this.player); }
      if (e.code === 'KeyQ' && !e.repeat) this.dash(this.player);
      if (e.code === 'KeyR') this.reload(this.player);
      if (e.code.startsWith('Digit')) { const n = Number(e.code.slice(5)) - 1; if (n >= 0 && n < this.player.inv.length) this.select(this.player, n); }
      this.keys[e.code] = true;
    });
    on(window, 'keyup', (e: KeyboardEvent) => { this.keys[e.code] = false; if (e.code === 'Tab') { this.scoreboard = false; this.emit({ type: 'score', rows: [] }); } });
    on(window, 'blur', () => { this.keys = {}; this.firing = false; });
    on(window, 'resize', () => {
      for (const c of [this.camera, this.vmCam]) { c.aspect = innerWidth / innerHeight; c.updateProjectionMatrix(); }
      this.renderer.setSize(innerWidth, innerHeight, false); this.composer.setSize(innerWidth, innerHeight);
    });
  }
  lock() {
    if (this.ended) return;
    audio.resume();
    try { const p: any = this.canvas.requestPointerLock?.({ unadjustedMovement: true }); if (!this.canvas.requestPointerLock) this.useFallback(); else if (p?.catch) p.catch(() => { try { const q: any = this.canvas.requestPointerLock(); q?.catch?.(() => this.useFallback()); } catch { this.useFallback(); } }); } catch { this.useFallback(); }
    setTimeout(() => { if (!this.active && !this.ended && document.pointerLockElement !== this.canvas) this.useFallback(); }, 700);
  }
  useFallback() { if (this.ended) return; this.fallback = true; this.setActive(true); }
  setActive(a: boolean) {
    if (this.active === a) return; this.active = a; this.keys = {}; this.firing = false; if (a) { this.started = true; this.clock.update(); }
    audio.suspend(!a); this.emit({ type: 'lock', locked: a });
  }
  setOptions(o: { sens?: number; fov?: number }) { if (o.sens) this.cfg.sens = o.sens; if (o.fov) this.cfg.fov = o.fov; }
  toggleZoom() { this.zoom = !this.zoom; audio.play('pickup', { volume: 0.15, rate: this.zoom ? 1.6 : 1.3 }); }
  cycle(b: any, dir: number) { if (b.inv.length < 2) return; this.select(b, (b.cur + dir + b.inv.length) % b.inv.length); }
  select(b: any, i: number) {
    if (i === b.cur || b.dead) return; b.cur = i; b.reloadT = 0; b.burst = 0; b.cool = Math.max(b.cool, 0.35);
    if (b === this.player) { this.zoom = false; this.switchT = 1; this.setViewWeapon(); audio.play('pickup', { volume: 0.2, rate: 0.8 }); } else this.botGun(b);
  }

  // ================================================================ physics
  resolve(b: any, axis: number, wasGround: boolean) {
    const p = b.pos; const near = this.level.query(p.x - R - 0.1, p.x + R + 0.1, p.z - R - 0.1, p.z + R + 0.1);
    for (const x of near) {
      if (!(p.x + R > x.minX && p.x - R < x.maxX && p.z + R > x.minZ && p.z - R < x.maxZ && p.y + HGT > x.minY && p.y < x.maxY)) continue;
      if (axis === 1) {
        if (b.vel.y <= 0 || p.y > x.maxY - 0.4) { p.y = x.maxY; if (b.vel.y < 0) b.vel.y = 0; b.ground = true; }
        else { p.y = x.minY - HGT - 0.001; b.vel.y = Math.min(0, b.vel.y); }
        continue;
      }
      if (x.maxY - p.y <= STEP && (wasGround || b.vel.y <= 0)) { p.y = x.maxY; continue; }
      const k = axis === 0 ? 'x' : 'z'; const mn = axis === 0 ? x.minX : x.minZ, mx = axis === 0 ? x.maxX : x.maxZ;
      p[k] = p[k] < (mn + mx) / 2 ? mn - R - 0.001 : mx + R + 0.001; b.vel[k] = 0;
    }
  }
  move(b: any, dt: number) {
    const was = b.ground; const n = Math.max(1, Math.ceil(b.vel.length() * dt / 0.3)); const s = dt / n;
    for (let i = 0; i < n; i++) {
      b.pos.x += b.vel.x * s; this.resolve(b, 0, was); b.pos.z += b.vel.z * s; this.resolve(b, 2, was);
      b.pos.y += b.vel.y * s; b.ground = false; this.resolve(b, 1, was);
      if (b.pos.y <= 0) { b.pos.y = 0; if (b.vel.y < 0) b.vel.y = 0; b.ground = true; }
    }
    if (b.ground) b.jumps = 0;
    const H = this.level.H - 0.5; b.pos.x = THREE.MathUtils.clamp(b.pos.x, -H, H); b.pos.z = THREE.MathUtils.clamp(b.pos.z, -H, H);
  }
  steer(b: any, wish: THREE.Vector3, dt: number, speed: number) {
    if (b.dashT > 0) b.dashT -= dt;
    else { const accel = b.ground ? 11 : 3; const k = Math.min(1, accel * dt); b.vel.x += (wish.x * speed - b.vel.x) * k; b.vel.z += (wish.z * speed - b.vel.z) * k; }
    b.vel.y -= GRAV * dt; b.dashCd = Math.max(0, b.dashCd - dt); this.move(b, dt);
    // Jump pads, teleporters, lava
    if (b.padCd > 0) b.padCd -= dt; if (b.portCd > 0) b.portCd -= dt;
    for (const pd of this.level.pads) if (b.padCd <= 0 && Math.abs(b.pos.y - pd.pos.y) < 1 && Math.hypot(b.pos.x - pd.pos.x, b.pos.z - pd.pos.z) < 1.3) {
      b.vel.copy(pd.vel); b.ground = false; b.jumps = 1; b.padCd = 0.6; b.pos.y += 0.1;
      if (this.near(b, 40)) audio.play('blaster', { volume: 0.5 * this.vol(b), rate: 0.6 });
    }
    for (const pt of this.level.ports) for (const [from, to] of [[pt.a, pt.b], [pt.b, pt.a]]) if (b.portCd <= 0 && Math.abs(b.pos.y - from.y) < 2 && Math.hypot(b.pos.x - from.x, b.pos.z - from.z) < 1.1) {
      this.fx.puff(_a.copy(b.pos).setY(b.pos.y + 1), pt.color, 3, 0.4, { grow: 1.5 });
      const dir = _b.set(-to.x, 0, -to.z).normalize(); b.pos.copy(to).addScaledVector(dir, 2.2); b.vel.set(dir.x * 5, 1, dir.z * 5); b.portCd = 1.2; b.yaw = Math.atan2(-dir.x, -dir.z);
      this.fx.puff(_a.copy(b.pos).setY(b.pos.y + 1), pt.color, 3, 0.4, { grow: 1.5 }); if (this.near(b, 40)) audio.play('lazer', { volume: 0.6 * this.vol(b), rate: 0.5 });
      if (b.isBot) b.ai.path = [];
    }
    if (b.pos.y < 0.3 && this.level.hazards.length && this.level.inHazard(b.pos.x, b.pos.z)) { this.damage(b, 45 * dt, b.burnBy ?? b, -1, b.pos, false, true); b.burn = Math.max(b.burn, 1.5); }
  }
  jump(b: any) {
    if (b.dead || (b === this.player && (!this.active || this.countdown > 0))) return;
    if (b.ground) { b.vel.y = JUMP; b.ground = false; b.jumps = 1; }
    else if (b.jumps < 2) { b.vel.y = JUMP2; b.jumps = 2; const w = this.wishDir(b); if (b === this.player && w.lengthSq() > 0) { b.vel.x += w.x * 2; b.vel.z += w.z * 2; } this.fx.puff(_a.copy(b.pos), 0xcfd8e0, 0.8, 0.35, { smoke: true, additive: false, grow: 2, alpha: 0.5 }); if (b === this.player) audio.play('sword', { volume: 0.3, rate: 1.6 }); }
  }
  dash(b: any, dir?: THREE.Vector3) {
    if (b.dead || b.dashCd > 0 || (b === this.player && (!this.active || this.countdown > 0))) return;
    const d = dir ?? this.wishDir(b); if (d.lengthSq() < 0.01) d.set(-Math.sin(b.yaw), 0, -Math.cos(b.yaw));
    b.vel.x = d.x * 22; b.vel.z = d.z * 22; b.vel.y = Math.max(b.vel.y, 2); b.dashT = 0.18; b.dashCd = 1.4;
    if (b === this.player) { audio.play('sword', { volume: 0.5, rate: 1.2 }); this.shake = Math.max(this.shake, 0.08); }
  }
  wishDir(b: any) {
    const k = this.keys; const f = (k.KeyW || k.ArrowUp ? 1 : 0) - (k.KeyS || k.ArrowDown ? 1 : 0), r = (k.KeyD ? 1 : 0) - (k.KeyA ? 1 : 0);
    const s = Math.sin(b.yaw), c = Math.cos(b.yaw); return new THREE.Vector3(-s * f + c * r, 0, -c * f - s * r).normalize();
  }
  near(b: any, d: number) { return b === this.player || b.pos.distanceTo(this.player.pos) < d; }
  vol(b: any) { return b === this.player ? 1 : THREE.MathUtils.clamp(1 - b.pos.distanceTo(this.player.pos) / 110, 0.05, 1); }

  // ================================================================ weapons
  eye(b: any, out = new THREE.Vector3()) { return out.set(b.pos.x, b.pos.y + EYE, b.pos.z); }
  chest(b: any, out = new THREE.Vector3()) { return out.set(b.pos.x, b.pos.y + 1.15, b.pos.z); }
  box(b: any) { return { minX: b.pos.x - R, maxX: b.pos.x + R, minY: b.pos.y, maxY: b.pos.y + HGT, minZ: b.pos.z - R, maxZ: b.pos.z + R }; }
  aimDir(b: any, out = new THREE.Vector3()) { return out.set(-Math.sin(b.yaw) * Math.cos(b.pitch), Math.sin(b.pitch), -Math.cos(b.yaw) * Math.cos(b.pitch)); }
  muzzle(b: any, out = new THREE.Vector3()) {
    if (b === this.player && this.vm?.gun) { this.vm.gun.group.updateWorldMatrix(true, false); return this.vm.gun.group.localToWorld(out.copy(this.vm.gun.muzzle)); }
    this.eye(b, out); const d = this.aimDir(b, _d); out.addScaledVector(d, 0.7); out.x += Math.cos(b.yaw) * 0.22; out.z -= Math.sin(b.yaw) * 0.22; out.y -= 0.25; return out;
  }
  spreadOf(b: any, w: Weapon) {
    const moving = Math.hypot(b.vel.x, b.vel.z) / 8; const air = b.ground ? 0 : 0.6; const zoom = b === this.player && this.zoom ? (w.scope ? 0.05 : 0.45) : 1;
    return w.spread * (1 + moving * 0.8 + air) * zoom + (b === this.player && this.keys.ShiftLeft && moving > 0.5 ? 0.03 : 0);
  }
  tryFire(b: any, dt: number, held: boolean, edge: boolean) {
    const w = this.cw(b); const a = b.ammo[w.id]; b.cool -= dt;
    if (b.reloadT > 0) { b.reloadT -= dt; if (b.reloadT <= 0) { const take = Math.min(w.mag - a.mag, b.isBot ? w.mag : a.reserve); a.mag += take; if (!b.isBot) a.reserve -= take; } return; }
    if (b.cool > 0) return;
    if (b.burst > 0) { this.fire(b, w); b.burst--; b.cool = b.burst > 0 ? 60 / w.rpm : Math.max(0.18, 60 / w.rpm * w.burst * 0.9); return; }
    const want = w.auto ? held : edge;
    if (!want) return;
    if (a.mag <= 0) { this.reload(b); if (b === this.player) audio.play('pickup', { volume: 0.25, rate: 0.5 }); return; }
    if (w.burst) { b.burst = w.burst - 1; this.fire(b, w); b.cool = 60 / w.rpm; return; }
    this.fire(b, w); b.cool = 60 / w.rpm;
  }
  reload(b: any) {
    const w = this.cw(b), a = b.ammo[w.id]; if (!a || b.reloadT > 0 || a.mag >= w.mag || (!b.isBot && a.reserve <= 0)) return;
    b.reloadT = w.reload; b.burst = 0; if (b === this.player) { this.zoom = false; audio.play('sword', { volume: 0.25, rate: 0.7 }); }
  }
  fire(b: any, w: Weapon) {
    const a = b.ammo[w.id]; if (a.mag <= 0) return; a.mag--; b.lastShot = this.time;
    const eye = this.eye(b); const dir = this.aimDir(b); const muzzle = this.muzzle(b);
    const quad = b.quad > 0 ? 4 : 1; const dmgK = quad * (b.isBot ? SKILL.dmg[b.skill] : 1); const spread = this.spreadOf(b, w);
    const n = w.fire === 'pellet' || (w.fire === 'proj' && w.pellets > 1) ? w.pellets : 1;
    for (let k = 0; k < n; k++) {
      const d = dir.clone(); if (spread > 0) { d.x += (Math.random() - 0.5) * spread * 2; d.y += (Math.random() - 0.5) * spread * 2; d.z += (Math.random() - 0.5) * spread * 2; d.normalize(); }
      if (w.fire === 'proj') this.spawnProj(b, w, muzzle, eye, d, dmgK);
      else this.hitscan(b, w, eye, muzzle, d, dmgK, w.fire === 'beam' ? w.range : Math.max(w.range * 2.5, 300));
    }
    // Feedback
    if (b === this.player) {
      this.recoil = Math.min(1.6, this.recoil + 0.35 + w.recoil * 0.12); b.pitch = Math.min(1.5, b.pitch + w.recoil * 0.0035 * (this.zoom ? 0.6 : 1)); b.yaw += (Math.random() - 0.5) * w.recoil * 0.0015;
      this.shake = Math.max(this.shake, Math.min(0.25, w.recoil * 0.02)); if (this.vm) this.vm.flash = 1;
    } else if (b.gunObj) b.gunObj.flash = 1;
    const v = this.vol(b);
    if (w.fire !== 'beam' || Math.random() < 0.25) audio.play(w.sfx, { volume: w.vol * v * (b === this.player ? 1 : 0.8), rate: w.pitch, throttle: w.rpm > 900 ? 0.035 : 0.01 });
    if (w.recoil >= 4 && v > 0.3) audio.thump(Math.min(1, w.recoil / 8) * v);
    if (w.model.muzzle !== 'suppressor' && w.fire !== 'beam') this.fx.puff(muzzle, w.fire === 'proj' ? w.color : 0xffc880, 0.25 + Math.min(0.5, w.dmg / 200), 0.05, { grow: 1.2 });
  }
  hitscan(b: any, w: Weapon, eye: THREE.Vector3, muzzle: THREE.Vector3, d: THREE.Vector3, dmgK: number, range: number) {
    let t = this.level.ray(eye, d, range); const hits: { b: any; t: number }[] = [];
    for (const o of this.bodies) { if (o === b || o.dead) continue; const tb = rayBox(eye.x, eye.y, eye.z, d.x, d.y, d.z, t, this.box(o), 0.05); if (tb >= 0 && tb <= t) hits.push({ b: o, t: tb }); }
    hits.sort((p, q) => p.t - q.t); const pierce = w.name === 'Gauss Rail' || w.name === 'Anzio 20mm';
    const struck = pierce ? hits : hits.slice(0, 1); if (!pierce && struck[0]) t = struck[0].t;
    const end = eye.clone().addScaledVector(d, t);
    for (const h of struck) {
      const at = eye.clone().addScaledVector(d, h.t); const head = at.y > h.b.pos.y + HGT - 0.32;
      const falloff = w.fire === 'beam' ? 1 : THREE.MathUtils.clamp(1.15 - h.t / (w.range * 1.6), w.cls === 'Shotgun' ? 0.25 : 0.55, 1);
      this.damage(h.b, w.dmg * dmgK * falloff * (head ? w.head : 1), b, w.id, at, head);
      if (w.name === 'Tesla Arc Caster') this.chain(b, h.b, w, dmgK);
      if (w.name === "Dragon's Breath" || w.name === 'Inferno Napalm Thrower') { h.b.burn = 3; h.b.burnBy = b; }
    }
    const wide = w.fire === 'beam' ? 0.04 : w.cls === 'Sniper' ? 0.02 : 0.01;
    if (w.fire === 'beam' || w.cls === 'Sniper' || w.cls === 'Energy' || Math.random() < 0.6) this.fx.tracer(muzzle, end, w.color, wide, w.fire === 'beam' ? 0.05 : w.cls === 'Sniper' ? 0.35 : 0.06);
    if (w.name === 'Inferno Napalm Thrower') for (let k = 0; k < 2; k++) this.fx.puff(muzzle.clone().lerp(end, Math.random()), 0xff6a1a, 0.8 + Math.random(), 0.35, { grow: 1.6, vy: 1 });
    if (!struck.length && t < range - 0.01) this.fx.impact(end, this.normalAt(end, d), w.color, w.cls === 'Sniper' ? 1.6 : 1);
    else if (struck.length) this.fx.blood(end, 1);
  }
  chain(b: any, first: any, w: Weapon, k: number) {
    let from = first; const done = new Set([b, first]);
    for (let j = 0; j < 2; j++) {
      const next = this.bodies.find(o => !done.has(o) && !o.dead && o.pos.distanceTo(from.pos) < 9); if (!next) break; done.add(next);
      this.fx.tracer(this.chest(from), this.chest(next, _c).clone(), w.color, 0.03, 0.08); this.damage(next, w.dmg * k * 0.6, b, w.id, next.pos, false); from = next;
    }
  }
  normalAt(p: THREE.Vector3, d: THREE.Vector3) {
    if (p.y < 0.05) return new THREE.Vector3(0, 1, 0);
    const near = this.level.query(p.x - 0.1, p.x + 0.1, p.z - 0.1, p.z + 0.1); let best = null, bd = 0.08;
    for (const b of near) for (const [dist, n] of [[Math.abs(p.x - b.minX), [-1, 0, 0]], [Math.abs(p.x - b.maxX), [1, 0, 0]], [Math.abs(p.z - b.minZ), [0, 0, -1]], [Math.abs(p.z - b.maxZ), [0, 0, 1]], [Math.abs(p.y - b.maxY), [0, 1, 0]], [Math.abs(p.y - b.minY), [0, -1, 0]]] as const)
      if (dist < bd && p.x > b.minX - 0.1 && p.x < b.maxX + 0.1 && p.z > b.minZ - 0.1 && p.z < b.maxZ + 0.1 && p.y > b.minY - 0.1 && p.y < b.maxY + 0.1) { bd = dist; best = new THREE.Vector3(...n); }
    return best ?? d.clone().negate();
  }
  projMat(color: string, kind: string) {
    const key = color + kind; let m = this.projMats.get(key);
    if (!m) { m = kind === 'shell' ? new THREE.MeshStandardMaterial({ color: 0x2a2e26, metalness: 0.6, roughness: 0.4, emissive: new THREE.Color(color), emissiveIntensity: 0.4 }) : new THREE.MeshBasicMaterial({ color: new THREE.Color(color).multiplyScalar(3), toneMapped: false }); this.projMats.set(key, m); }
    return m;
  }
  spawnProj(b: any, w: Weapon, muzzle: THREE.Vector3, eye: THREE.Vector3, d: THREE.Vector3, k: number) {
    const p = w.proj!; const shell = p.grav > 10 && p.splash > 0;
    // Aim from the muzzle at whatever the crosshair is on
    const t = this.level.ray(eye, d, 300); const target = eye.clone().addScaledVector(d, Math.max(4, t)); const v = target.sub(muzzle).normalize().multiplyScalar(p.speed);
    const mesh = new THREE.Mesh(this.projGeo, this.projMat(w.color, shell ? 'shell' : 'glow')); const s = p.size; mesh.scale.set(s, s, p.rocket ? s * 3.5 : shell ? s * 1.4 : s * (p.speed > 80 ? 5 : 1.8));
    mesh.position.copy(muzzle); this.scene.add(mesh);
    this.shots.push({ mesh, pos: muzzle.clone(), vel: v, w, owner: b, dmg: w.dmg * k, age: 0, trail: 0, stuck: false, bounces: 0 });
  }
  updateShots(dt: number) {
    for (let i = this.shots.length - 1; i >= 0; i--) {
      const s = this.shots[i]; const p = s.w.proj; s.age += dt;
      const fuseOut = p.fuse && s.age > p.fuse;
      if (fuseOut || s.age > 6) { this.detonate(s, null); this.removeShot(i); continue; }
      if (p.pull) for (const o of this.bodies) { if (o.dead || o === s.owner) continue; const dd = o.pos.distanceTo(s.pos); if (dd < 10) { _a.copy(s.pos).sub(o.pos).normalize(); o.vel.addScaledVector(_a, (1 - dd / 10) * 40 * dt); } }
      if (s.stuck) { s.mesh.scale.multiplyScalar(1 + Math.sin(s.age * 30) * 0.02); continue; }
      s.vel.y -= p.grav * dt;
      if (p.rocket && s.vel.length() < p.speed * 1.8) s.vel.multiplyScalar(1 + 1.5 * dt);
      if (p.homing && s.age > 0.12) {
        let best = null, bd = 60; for (const o of this.bodies) { if (o === s.owner || o.dead) continue; const dd = o.pos.distanceTo(s.pos); const toward = _a.copy(this.chest(o, _b)).sub(s.pos).normalize().dot(_c.copy(s.vel).normalize()); if (dd < bd && toward > 0.2) { bd = dd; best = o; } }
        if (best) { const sp = s.vel.length(); this.chest(best, _a).sub(s.pos).normalize().multiplyScalar(sp); s.vel.lerp(_a, Math.min(1, p.homing * dt)).setLength(sp); }
      }
      const L = s.vel.length() * dt; _b.copy(s.vel).normalize();
      let t = this.level.ray(s.pos, _b, L); let hit = null;
      for (const o of this.bodies) { if (o === s.owner && s.age < 0.25 || o.dead) continue; const tb = rayBox(s.pos.x, s.pos.y, s.pos.z, _b.x, _b.y, _b.z, t, this.box(o), p.size); if (tb >= 0 && tb <= t) { t = tb; hit = o; } }
      if (t < L) {
        const at = s.pos.clone().addScaledVector(_b, t);
        if (hit) { const head = at.y > hit.pos.y + HGT - 0.32; this.damage(hit, s.dmg * (head ? s.w.head : 1), s.owner, s.w.id, at, head); if (p.burn) { hit.burn = 3; hit.burnBy = s.owner; } if (s.w.name === 'Cryo Lance') hit.slow = 2.5; if (p.splash) this.detonate(s, hit, at); else this.fx.blood(at); this.removeShot(i); continue; }
        const n = this.normalAt(at, _b);
        if (p.bounce && s.bounces < 6) { s.pos.copy(at).addScaledVector(n, 0.05); s.vel.reflect(n).multiplyScalar(0.6); s.bounces++; if (s.w.cls === 'Shotgun') s.dmg *= 0.8; continue; }
        if (p.fuse && p.splash && !p.bounce) { s.stuck = true; s.pos.copy(at).addScaledVector(n, 0.05); s.mesh.position.copy(s.pos); continue; }
        if (p.splash) this.detonate(s, null, at); else this.fx.impact(at, n, s.w.color);
        this.removeShot(i); continue;
      }
      s.pos.addScaledVector(s.vel, dt); s.mesh.position.copy(s.pos); s.mesh.lookAt(_c.copy(s.pos).add(s.vel));
      if ((p.rocket || p.homing || p.grav > 10 || p.pull) && (s.trail -= dt) <= 0) { s.trail = 0.03; this.fx.puff(s.pos, p.rocket ? 0x8a8580 : s.w.color, p.rocket ? 0.6 : 0.3, p.rocket ? 0.9 : 0.25, { smoke: p.rocket, additive: !p.rocket, grow: 2.2, alpha: 0.55 }); if (p.rocket) this.fx.puff(s.pos, 0xffa040, 0.35, 0.06); }
    }
  }
  removeShot(i: number) { this.scene.remove(this.shots[i].mesh); this.shots.splice(i, 1); }
  detonate(s: any, direct: any, at = s.pos) {
    const p = s.w.proj; if (!p.splash) return; const r = p.splash;
    this.fx.explosion(at, r * 0.7, p.pull ? 0xc084fc : p.burn ? 0xff5a1a : 0xffa040);
    const dd = at.distanceTo(this.player.pos); this.shake = Math.max(this.shake, THREE.MathUtils.clamp(1 - dd / (r * 6), 0, 0.7));
    audio.play(dd < 35 ? 'explosion' : 'explode', { volume: THREE.MathUtils.clamp(1 - dd / 120, 0.1, 1) * 0.9, throttle: 0.02, rate: p.pull ? 0.5 : 1 }); if (dd < 40) audio.thump(1 - dd / 40);
    for (const o of this.bodies) {
      if (o.dead) continue; const c = this.chest(o, _a); const dist = o === direct ? 0 : c.distanceTo(at); if (dist > r) continue;
      if (o !== direct && !this.level.los(at.clone().setY(at.y + 0.2), c)) continue;
      const f = 1 - dist / r; const push = _c.copy(c).sub(at).setY(0); if (push.lengthSq() > 0.01) push.normalize();
      o.vel.addScaledVector(push, f * 14); o.vel.y += f * (o === s.owner ? 10 : 6); o.ground = false;
      this.damage(o, s.dmg * (0.3 + 0.7 * f) * (o === s.owner ? 0.4 : 1), s.owner, s.w.id, at, false);
    }
  }
  damage(b: any, amount: number, from: any, wid: number, at: THREE.Vector3, head: boolean, env = false) {
    if (b.dead || this.ended || this.countdown > 0) return;
    if (b.dashT > 0 && from !== b) amount *= 0.5;
    const soak = Math.min(b.armor, amount * 0.66); b.armor -= soak; b.hp -= amount - soak;
    if (b === this.player && !env) { this.hurt = Math.min(1, this.hurt + amount / 45); if (from !== b) this.hurtDir = Math.atan2(at.x - b.pos.x, at.z - b.pos.z) + b.yaw + Math.PI; if (Math.random() < 0.5) audio.play('hit', { volume: 0.3, rate: 1.3, throttle: 0.12 }); }
    if (b === this.player && env) this.hurt = Math.min(1, this.hurt + amount / 30);
    if (from === this.player && b !== this.player) { this.hitAt = performance.now(); this.headHit = head; audio.play('pickup', { volume: head ? 0.4 : 0.22, rate: head ? 2.4 : 2, throttle: 0.04, jitter: 0 }); }
    if (b.isBot && from && from !== b) { b.ai.target = from; b.ai.seenAt = this.time; b.ai.lastSeen.copy(from.pos); }
    if (b.hp <= 0) this.kill(b, from ?? b, wid, head);
  }
  kill(b: any, by: any, wid: number, head: boolean) {
    b.dead = RESPAWN; b.hp = 0; b.deaths++; b.streak = 0; b.killer = by === b ? 'yourself' : by.name; b.burn = 0;
    if (by === b) b.frags -= 1; else { by.frags += 1; by.streak++; by.bestStreak = Math.max(by.bestStreak, by.streak); }
    this.fx.blood(this.chest(b), 4); this.fx.puff(this.chest(b), 0x5a0808, 1.6, 0.8, { additive: false, grow: 1.5, alpha: 0.8 });
    if (b.char) b.char.root.visible = false;
    audio.play(b === this.player ? 'playerDeath' : 'death', { volume: 0.7 * this.vol(b) });
    const you = by === this.player && b !== this.player ? 'killer' : b === this.player ? 'victim' : null;
    this.emit({ type: 'feed', item: { id: ++this.feedId, killer: by === b ? '' : by.name, victim: b.name, weapon: wid >= 0 ? WEAPONS[wid].name : 'Lava', you, head } });
    if (by === this.player && b !== this.player) { this.killAt = performance.now(); const st = by.streak; if (st >= 3) this.emit({ type: 'toast', text: ['', '', '', 'KILLING SPREE', 'RAMPAGE', 'DOMINATING', 'UNSTOPPABLE', 'GODLIKE'][Math.min(7, st)] || 'GODLIKE', tone: 'good' }); }
    if (by.frags >= this.cfg.fragLimit) this.finish();
  }
  respawn(b: any, first = false) {
    const others = this.bodies.filter(o => o !== b && !o.dead); let best = this.level.spawns[0], bd = -1;
    for (const s of this.level.spawns) { const d = others.length ? Math.min(...others.map(o => o.pos.distanceTo(s))) : 999; const sc = d + Math.random() * 12; if (sc > bd) { bd = sc; best = s; } }
    b.pos.copy(best ?? new THREE.Vector3()); b.vel.set(0, 0, 0); b.hp = 100; b.armor = 0; b.quad = 0; b.haste = 0; b.dead = 0; b.dashT = 0; b.cool = 0.4; b.burn = 0; b.slow = 0; b.reloadT = 0; b.burst = 0;
    if (!first) this.loadout(b);
    b.yaw = Math.atan2(best.x, best.z); b.pitch = 0;
    if (b === this.player) { this.zoom = false; this.setViewWeapon(); }
    else { b.char.root.visible = true; b.ai.path = []; b.ai.target = null; this.botGun(b); }
  }

  // ================================================================ pickups
  updatePickups(dt: number) {
    for (const pk of this.pickups) {
      pk.icon.rotation.y += dt * 1.2; pk.icon.position.y = 0.35 + Math.sin(this.time * 2 + pk.phase) * 0.1;
      if (!pk.active) { if ((pk.timer -= dt) <= 0) { pk.active = true; pk.icon.visible = true; pk.halo.material.opacity = 0.7; if (pk.kind === 'weapon') this.rollWeapon(pk); } continue; }
      for (const b of this.bodies) {
        if (b.dead || Math.hypot(b.pos.x - pk.pos.x, b.pos.z - pk.pos.z) > 1.3 || Math.abs(b.pos.y - pk.pos.y) > 1.6) continue;
        if (!this.grab(b, pk)) continue;
        pk.active = false; pk.timer = PICK[pk.kind].respawn; pk.icon.visible = false; pk.halo.material.opacity = 0.12; break;
      }
    }
  }
  grab(b: any, pk: any) {
    const k = pk.kind as Kind; let msg = PICK[k].label;
    if (k === 'health') { if (b.hp >= 100) return false; b.hp = Math.min(100, b.hp + 25); }
    else if (k === 'mega') { if (b.hp >= 200) return false; b.hp = Math.min(200, b.hp + 100); }
    else if (k === 'armor') { if (b.armor >= 150) return false; b.armor = Math.min(150, b.armor + 50); }
    else if (k === 'ammo') { let need = false; for (const id of b.inv) { const w = WEAPONS[id], a = b.ammo[id]; if (a.reserve < w.reserve) { need = true; a.reserve = Math.min(w.reserve * 2, a.reserve + Math.ceil(w.reserve * 0.5)); } } if (!need) return false; }
    else if (k === 'quad') b.quad = 20;
    else if (k === 'haste') b.haste = 15;
    else if (k === 'weapon') { const isNew = this.give(b, pk.weapon); msg = (isNew ? '' : 'Ammo: ') + WEAPONS[pk.weapon].name; if (isNew) { this.select(b, b.inv.length - 1); } }
    if (b === this.player) { audio.play('pickup', { volume: 0.7, throttle: 0 }); this.emit({ type: 'toast', text: msg, tone: k === 'quad' || k === 'mega' ? 'good' : 'info' }); }
    else if (k === 'quad' || k === 'mega') this.emit({ type: 'toast', text: `${b.name} took ${PICK[k].label}`, tone: 'bad' });
    return true;
  }

  // ================================================================ player
  updatePlayer(dt: number) {
    const p = this.player;
    if (p.dead) { if ((p.dead -= dt) <= 0) this.respawn(p); return; }
    const k = this.keys; const sprint = !!(k.ShiftLeft || k.ShiftRight) && (k.KeyW || k.ArrowUp) && !this.zoom;
    const w = this.cw(p);
    const speed = 7.2 * w.move * (sprint ? 1.5 : 1) * (p.haste > 0 ? 1.35 : 1) * (p.slow > 0 ? 0.55 : 1) * (this.zoom ? 0.7 : 1);
    this.steer(p, this.wishDir(p), dt, speed);
    p.quad = Math.max(0, p.quad - dt); p.haste = Math.max(0, p.haste - dt); p.slow = Math.max(0, p.slow - dt);
    this.burnTick(p, dt);
    if (this.switchT > 0) { this.switchT = Math.max(0, this.switchT - dt * 3); this.fireEdge = false; return; }
    this.tryFire(p, dt, this.firing && !sprint, this.fireEdge && !sprint); this.fireEdge = false;
    if (this.zoom && p.reloadT > 0) this.zoom = false;
  }
  burnTick(b: any, dt: number) { if (b.burn > 0) { b.burn -= dt; this.damage(b, 9 * dt, b.burnBy ?? b, -1, b.pos, false, true); if (Math.random() < dt * 12) this.fx.puff(_a.copy(b.pos).setY(b.pos.y + 0.5 + Math.random()), 0xff6a1a, 0.6, 0.35, { grow: 1.5, vy: 1.5 }); } }

  // ================================================================ bots
  botGun(b: any) {
    const id = b.inv[b.cur]; if (b.gunId === id || !b.char) return; b.gunId = id;
    this.gun(id).then(g => {
      if (b.gunId !== id) return; if (b.gunObj) b.char.root.remove(b.gunObj.obj);
      const obj = g.group.clone(); obj.position.set(-0.2, 1.28, 0.3); obj.scale.setScalar(1 / b.char.root.scale.x);
      const flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.fx.fire, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0, toneMapped: false }));
      flash.material.color.setScalar(3); flash.position.copy(g.muzzle); flash.scale.setScalar(0.45); obj.add(flash);
      b.char.root.add(obj); b.gunObj = { obj, spr: flash, flashV: 0, set flash(v) { this.flashV = v; } };
    });
  }
  visibleEnemies(b: any) {
    const eye = this.eye(b); const out = [];
    for (const o of this.bodies) { if (o === b || o.dead) continue; const d = o.pos.distanceTo(b.pos); if (d > 140) continue;
      const ang = Math.abs(wrap(Math.atan2(-(o.pos.x - b.pos.x), -(o.pos.z - b.pos.z)) - b.yaw)); if (ang > 1.6 && d > 12 && b.ai.target !== o) continue;
      if (this.level.los(eye, this.chest(o, _c))) out.push({ o, d }); }
    return out.sort((p, q) => p.d - q.d);
  }
  bestWeapon(b: any, dist: number) {
    let best = b.cur, bs = -1;
    b.inv.forEach((id, i) => { const w = WEAPONS[id], a = b.ammo[id]; if (a.mag <= 0 && a.reserve <= 0) return; const fit = dist < 15 ? (w.cls === 'Shotgun' || w.fire === 'beam' ? 2 : 1) : dist > 50 ? (w.cls === 'Sniper' || w.cls === 'Marksman' ? 2 : w.cls === 'Shotgun' ? 0.2 : 1) : 1; const sc = fit * (1 + w.tier * 0.3) * (w.proj?.splash && dist < 6 ? 0.3 : 1); if (sc > bs) { bs = sc; best = i; } });
    return best;
  }
  updateBot(b: any, dt: number) {
    const ai = b.ai, S = b.skill, lv = this.level;
    if (b.dead) { if ((b.dead -= dt) <= 0) this.respawn(b); return; }
    b.quad = Math.max(0, b.quad - dt); b.haste = Math.max(0, b.haste - dt); b.slow = Math.max(0, b.slow - dt); this.burnTick(b, dt);
    if ((ai.think -= dt) <= 0) {
      ai.think = 0.22 + Math.random() * 0.12;
      const vis = this.visibleEnemies(b); const t = vis[0]?.o ?? null;
      if (t) { if (ai.target !== t || this.time - ai.seenAt > 1) ai.reactAt = this.time + SKILL.react[S] * (0.7 + Math.random() * 0.6); ai.target = t; ai.seenAt = this.time; ai.lastSeen.copy(t.pos); }
      else if (ai.target && (ai.target.dead || this.time - ai.seenAt > 6)) ai.target = null;
      ai.visible = !!t;
      const err = SKILL.err[S]; ai.noise.set((Math.random() - 0.5) * err * 2, (Math.random() - 0.5) * err);
      if (Math.random() < 0.3) ai.strafe *= -1;
      const dist = ai.target ? ai.target.pos.distanceTo(b.pos) : 50; const bw = this.bestWeapon(b, dist); if (bw !== b.cur && Math.random() < 0.5) this.select(b, bw);
      const w = this.cw(b);
      // Items worth a detour
      let best = null, bs = 0;
      for (const pk of this.pickups) {
        if (!pk.active || !pk.reach) continue;
        const v = pk.kind === 'health' ? (b.hp < 100 ? (100 - b.hp) / 35 : 0) : pk.kind === 'mega' ? 2.6 : pk.kind === 'armor' ? (b.armor < 100 ? 1.2 : 0) : pk.kind === 'quad' ? 3 : pk.kind === 'haste' ? 0.8 : pk.kind === 'ammo' ? 0.4 : WEAPONS[pk.weapon]?.tier > w.tier ? 1.6 : 0.2;
        const sc = (v / (1 + pk.pos.distanceTo(b.pos) / 18)) * (ai.visible && b.hp > 50 ? 0.3 : 1); if (sc > bs) { bs = sc; best = pk; }
      }
      let goal;
      if (ai.visible && b.hp > 40 && bs < 0.7) {
        ai.mode = 'fight'; const want = w.cls === 'Shotgun' || w.fire === 'beam' ? 6 : w.cls === 'Sniper' || w.cls === 'Marksman' ? 35 : w.proj?.splash ? 16 : 14;
        const a = Math.atan2(b.pos.x - ai.target.pos.x, b.pos.z - ai.target.pos.z) + ai.strafe * 0.8; goal = new THREE.Vector3(ai.target.pos.x + Math.sin(a) * want, 0, ai.target.pos.z + Math.cos(a) * want);
      } else if (best && bs > 0.15) { ai.mode = 'item'; goal = best.pos; }
      else if (ai.target) { ai.mode = 'hunt'; goal = ai.lastSeen.clone(); }
      else { ai.mode = 'roam'; if (!ai.roam || ai.roam.distanceTo(b.pos) < 4 || Math.random() < 0.02) { const enemy = this.bodies.filter(o => o !== b && !o.dead); ai.roam = Math.random() < 0.6 && enemy.length ? enemy[Math.floor(Math.random() * enemy.length)].pos.clone() : lv.spots[Math.floor(Math.random() * lv.spots.length)]?.pos.clone() ?? new THREE.Vector3(); } goal = ai.roam; }
      if (!ai.goal || goal.distanceTo(ai.goal) > 3 || !ai.path.length) { ai.path = lv.path(b.pos, goal); ai.goal = goal.clone(); }
      if (b.pos.distanceTo(ai.lastPos) < 0.5 && ai.mode !== 'fight') { ai.stuck += 0.3; if (ai.stuck > 0.9) { this.jump(b); ai.strafe *= -1; ai.path = lv.path(b.pos, lv.randomFree()); ai.stuck = 0; } } else ai.stuck = 0;
      ai.lastPos.copy(b.pos);
      if (ai.visible && b.ground && Math.random() < SKILL.jump[S]) { this.jump(b); if (S >= 3 && Math.random() < 0.5) setTimeout(() => this.jump(b), 250); }
    }
    while (ai.path.length && Math.hypot(ai.path[0].x - b.pos.x, ai.path[0].z - b.pos.z) < 1) ai.path.shift();
    const wish = ai.path.length ? _a.set(ai.path[0].x - b.pos.x, 0, ai.path[0].z - b.pos.z).normalize() : _a.set(0, 0, 0);
    if (ai.mode === 'fight' && ai.path.length < 2) wish.set(Math.cos(b.yaw) * ai.strafe, 0, -Math.sin(b.yaw) * ai.strafe);
    const w = this.cw(b);
    this.steer(b, wish.clone(), dt, 7 * SKILL.speed[S] * w.move * (b.haste > 0 ? 1.3 : 1) * (b.slow > 0 ? 0.55 : 1));
    // Dodge when shot at
    if (ai.visible && ai.target && this.time - ai.target.lastShot < 0.25 && Math.random() < SKILL.dodge[S] * dt * 2.5) this.dash(b, new THREE.Vector3(Math.cos(b.yaw) * ai.strafe, 0, -Math.sin(b.yaw) * ai.strafe));
    // Aim with lead and drop compensation
    let ty = b.yaw, tp = 0; const eye = this.eye(b);
    if (ai.visible && ai.target) {
      const tc = this.chest(ai.target, _c); if (S >= 3 && Math.random() < 0.3) tc.y += 0.45;
      const dist = eye.distanceTo(tc); const spd = w.fire === 'proj' ? w.proj.speed : 1e4; const tt = dist / spd;
      const tgt = tc.clone().addScaledVector(ai.target.vel, tt * SKILL.lead[S]);
      if (w.fire === 'proj' && w.proj.grav) tgt.y += 0.5 * w.proj.grav * tt * tt;
      if (w.proj?.splash && !w.proj.homing) tgt.y -= 0.9;
      const d = tgt.sub(eye); ty = Math.atan2(-d.x, -d.z) + ai.noise.x; tp = Math.atan2(d.y, Math.hypot(d.x, d.z)) + ai.noise.y;
    } else { const v = b.vel; if (Math.hypot(v.x, v.z) > 0.5) ty = Math.atan2(-v.x, -v.z); }
    const turn = SKILL.turn[S] * dt; const dy = wrap(ty - b.yaw);
    b.yaw += THREE.MathUtils.clamp(dy, -turn, turn); b.pitch += THREE.MathUtils.clamp(tp - b.pitch, -turn, turn);
    const canShoot = ai.visible && ai.target && this.time > ai.reactAt && Math.abs(dy) < 0.15 && (w.fire !== 'beam' || ai.target.pos.distanceTo(b.pos) < w.range);
    const a = b.ammo[w.id]; if (a.mag <= 0 || (!ai.visible && a.mag < w.mag * 0.5)) this.reload(b);
    this.tryFire(b, dt, !!canShoot, !!canShoot && Math.random() < 0.5);
    // Model
    const c = b.char; c.root.position.copy(b.pos); c.root.rotation.y = b.yaw + Math.PI;
    const sp = Math.min(1, Math.hypot(b.vel.x, b.vel.z) / 7);
    c.run?.setEffectiveWeight(sp > 0.5 ? sp : 0); c.walk?.setEffectiveWeight(sp <= 0.5 ? sp * 2 : 0); c.idle?.setEffectiveWeight(1 - sp);
    c.mixer.update(dt * (0.7 + sp * 0.6));
    if (b.gunObj) { b.gunObj.obj.rotation.set(-b.pitch, Math.PI, 0); b.gunObj.flashV *= Math.pow(0.00001, dt); b.gunObj.spr.material.opacity = b.gunObj.flashV; }
  }

  // ================================================================ view
  async setViewWeapon(first = false) {
    const id = this.player.inv[this.player.cur]; if (id === this.vmId && !first) return; this.vmId = id;
    const g = await this.gun(id); if (this.vmId !== id) return;
    if (this.vm) this.vmCam.remove(this.vm.root);
    const root = new THREE.Group(); const obj = g.group.clone(); root.add(obj);
    const flash = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.fx.fire, blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, opacity: 0, toneMapped: false }));
    flash.material.color.setScalar(3.5); flash.position.copy(g.muzzle); flash.scale.setScalar(0.22); obj.add(flash);
    const w = WEAPONS[id]; const pistol = w.cls === 'Pistol';
    const base = new THREE.Vector3(pistol ? 0.16 : 0.17, pistol ? -0.17 : -0.19, pistol ? -0.36 : -0.3 - Math.max(0, g.length - 0.9) * 0.2);
    const ads = new THREE.Vector3(0, -(w.model.h * 0.5 + (w.model.optic && w.model.optic !== 'iron' ? 0.07 : 0.035)), pistol ? -0.3 : -0.26);
    root.position.copy(base); this.vmCam.add(root);
    this.vm = { root, obj, flash, base, ads, gun: { group: obj, muzzle: g.muzzle }, flash: 0 };
    Object.defineProperty(this.vm, 'flash', { set: v => { flash.material.opacity = v; }, get: () => flash.material.opacity, configurable: true });
  }
  updateCamera(dt: number) {
    const p = this.player, cam = this.camera, w = this.cw(p);
    this.eye(p, cam.position); const spd = Math.hypot(p.vel.x, p.vel.z); const moving = p.ground && spd > 1;
    if (moving && this.active) this.bob += dt * spd * 1.25;
    cam.position.y += moving ? Math.sin(this.bob) * 0.03 * Math.min(1.5, spd / 7) : 0;
    if (p.dead) cam.position.y = p.pos.y + 0.4;
    cam.rotation.set(p.pitch, p.yaw, p.dead ? 0.6 : -this.sway.x * 1.5);
    if (this.shake > 0) { cam.position.x += (Math.random() - 0.5) * this.shake * 0.25; cam.position.y += (Math.random() - 0.5) * this.shake * 0.25; this.shake = Math.max(0, this.shake - dt * 2); }
    const scoped = this.zoom && w.scope; const targetFov = this.zoom ? this.cfg.fov * w.zoom : this.cfg.fov * (this.keys.ShiftLeft && spd > 9 ? 1.06 : 1);
    cam.fov += (targetFov - cam.fov) * Math.min(1, dt * 14); cam.updateProjectionMatrix();
    this.vmCam.position.copy(cam.position); this.vmCam.quaternion.copy(cam.quaternion);
    const vm = this.vm; if (!vm) return;
    vm.root.visible = !p.dead && !scoped;
    this.recoil = Math.max(0, this.recoil - dt * 7); this.sway.multiplyScalar(Math.pow(0.002, dt));
    const adsK = this.zoom && !scoped ? 1 : 0; const target = _a.copy(vm.base).lerp(vm.ads, adsK);
    const reload = p.reloadT > 0 ? Math.sin(Math.min(1, 1 - p.reloadT / w.reload) * Math.PI) : 0;
    target.x += Math.cos(this.bob * 0.5) * 0.012 * (1 - adsK) - this.sway.x * 0.6; target.y += Math.abs(Math.sin(this.bob * 0.5)) * 0.012 * (1 - adsK) + this.sway.y * 0.6 - reload * 0.12 - this.switchT * 0.25;
    target.z += this.recoil * 0.05;
    vm.root.position.lerp(target, Math.min(1, dt * 18));
    vm.root.rotation.set(this.recoil * 0.1 + reload * 0.6 - this.switchT * 0.8, this.sway.x * 2, -reload * 0.4 + this.sway.x * 2);
    vm.flash = vm.flash * Math.pow(0.00001, dt);
  }

  // ================================================================ world updates
  updateLights() {
    const cam = this.camera.position; const lamps = this.level.lamps; if (!lamps.length) return;
    const sorted = lamps.map(l => ({ l, d: l.pos.distanceToSquared(cam) })).sort((a, b) => a.d - b.d);
    this.lightPool.forEach((pl, i) => { const s = sorted[i]; if (!s) { pl.intensity = 0; return; } pl.position.copy(s.l.pos); pl.color.set(s.l.color); pl.intensity = s.l.i * (this.map.indoor ? 60 : 30); });
  }
  makeWeather() {
    const kind = this.map.weather; if (kind === 'none') return null; const n = kind === 'rain' ? 4000 : kind === 'snow' ? 3000 : 900;
    const pos = new Float32Array(n * 3); for (let i = 0; i < n; i++) pos.set([(Math.random() - 0.5) * 70, Math.random() * 30, (Math.random() - 0.5) * 70], i * 3);
    const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const col = kind === 'embers' ? 0xff7a2a : kind === 'fireflies' ? 0xd9f99d : kind === 'dust' ? 0xd8c4a0 : kind === 'rain' ? 0xa0b4c8 : 0xffffff;
    const m = new THREE.PointsMaterial({ color: new THREE.Color(col).multiplyScalar(kind === 'embers' || kind === 'fireflies' ? 3 : 1), size: kind === 'rain' ? 0.05 : kind === 'snow' ? 0.09 : 0.07, transparent: true, opacity: kind === 'dust' ? 0.35 : 0.85, depthWrite: false, toneMapped: !(kind === 'embers' || kind === 'fireflies'), blending: kind === 'embers' || kind === 'fireflies' ? THREE.AdditiveBlending : THREE.NormalBlending });
    const pts = new THREE.Points(g, m); pts.frustumCulled = false; this.scene.add(pts);
    return { pts, kind, fall: kind === 'rain' ? 22 : kind === 'snow' ? 1.6 : kind === 'embers' ? -1.2 : 0.2 };
  }
  updateWeather(dt: number) {
    const w = this.weather; if (!w) return; const p = w.pts.geometry.attributes.position; const c = this.camera.position;
    for (let i = 0; i < p.count; i++) {
      let x = p.getX(i), y = p.getY(i) - w.fall * dt, z = p.getZ(i);
      if (w.kind !== 'rain') { x += Math.sin(this.time * 0.7 + i) * dt * 0.4; z += Math.cos(this.time * 0.5 + i * 1.3) * dt * 0.4; }
      if (y < 0) y += 30; if (y > 30) y -= 30;
      if (x - c.x > 35) x -= 70; if (c.x - x > 35) x += 70; if (z - c.z > 35) z -= 70; if (c.z - z > 35) z += 70;
      p.setXYZ(i, x, y, z);
    }
    p.needsUpdate = true; w.pts.position.y = Math.floor(c.y / 30) * 30;
  }
  drawMinimap(canvas: HTMLCanvasElement | null) {
    if (!canvas || !this.mapCanvas || !this.player) return; const ctx = canvas.getContext('2d'); if (!ctx) return;
    const W = canvas.width, view = 90; const k = W / view; const p = this.player.pos; const mm = this.minimap;
    ctx.save(); ctx.clearRect(0, 0, W, W); ctx.fillStyle = 'rgba(8,9,11,0.85)'; ctx.fillRect(0, 0, W, W);
    ctx.translate(W / 2, W / 2); ctx.rotate(this.player.yaw); ctx.scale(k / mm.scale, k / mm.scale);
    ctx.translate(-(p.x + mm.offset) * mm.scale, -(p.z + mm.offset) * mm.scale); ctx.globalAlpha = 0.95; ctx.drawImage(this.mapCanvas, 0, 0); ctx.globalAlpha = 1;
    const dot = (x: number, z: number, r: number, fill: string) => { ctx.fillStyle = fill; ctx.beginPath(); ctx.arc((x + mm.offset) * mm.scale, (z + mm.offset) * mm.scale, r * mm.scale / k, 0, 6.28); ctx.fill(); };
    for (const pk of this.pickups) if (pk.active && (pk.kind === 'mega' || pk.kind === 'quad' || pk.kind === 'armor')) dot(pk.pos.x, pk.pos.z, 3, pk.kind === 'quad' ? '#c084fc' : pk.kind === 'mega' ? '#38bdf8' : '#facc15');
    for (const b of this.bodies) { if (b === this.player || b.dead) continue; const recent = this.time - b.lastShot < 2.5; const d = b.pos.distanceTo(p); if (d > 60 && !recent) continue; dot(b.pos.x, b.pos.z, 4.5, '#0b0b0c'); dot(b.pos.x, b.pos.z, 3.5, recent ? '#ef4444' : b.color); }
    ctx.restore();
    ctx.save(); ctx.translate(W / 2, W / 2); ctx.fillStyle = '#ffffff'; ctx.strokeStyle = '#0b0b0c'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(0, -9); ctx.lineTo(6.5, 7); ctx.lineTo(0, 3.5); ctx.lineTo(-6.5, 7); ctx.closePath(); ctx.stroke(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.75)'; ctx.font = '600 12px Oswald, sans-serif'; ctx.textAlign = 'center'; ctx.rotate(this.player.yaw); ctx.fillText('N', 0, -W / 2 + 14); ctx.restore();
  }

  // ================================================================ loop
  minimapCanvas: HTMLCanvasElement | null = null;
  loop = () => {
    this.raf = requestAnimationFrame(this.loop);
    this.clock.update(); const dt = Math.min(0.05, this.clock.getDelta());
    if (this.active && !this.ended) this.tick(dt);
    if (this.sun) { const c = this.player.pos; const d = this.map.light.sunDir; const snap = 4; const sx = Math.round(c.x / snap) * snap, sz = Math.round(c.z / snap) * snap; this.sun.position.set(sx + d[0] * 2, d[1] * 2, sz + d[2] * 2); this.sun.target.position.set(sx, 0, sz); }
    for (const m of this.level.lavaMats) { m.emissiveIntensity = 2 + Math.sin(this.time * 2) * 0.4; if (m.emissiveMap) m.emissiveMap.offset.set(this.time * 0.01, this.time * 0.006); }
    for (const a of this.level.animated) a.obj.rotation.z += dt * (a.spin || 1);
    this.updateCamera(dt); this.fx.update(dt); this.updateWeather(dt);
    if ((this.lightT -= dt) <= 0) { this.lightT = 0.25; this.updateLights(); }
    if ((this.mapT -= dt) <= 0) { this.mapT = 0.06; this.drawMinimap(this.minimapCanvas); }
    this.composer.render();
  };
  tick(dt: number) {
    this.time += dt;
    if (this.countdown > 0) {
      const before = Math.ceil(this.countdown); this.countdown -= dt;
      if (Math.ceil(this.countdown) !== before && this.countdown > 0) audio.play('pickup', { volume: 0.5, rate: 0.7, throttle: 0 });
      if (this.countdown <= 0) { this.emit({ type: 'toast', text: 'FIGHT!', tone: 'good' }); audio.play('roar', { volume: 0.6 }); }
      for (const b of this.bodies) if (b.char) { b.char.root.position.copy(b.pos); b.char.root.rotation.y = b.yaw + Math.PI; b.char.mixer.update(dt); }
      this.emitHud(dt); return;
    }
    this.timeLeft -= dt; if (this.timeLeft <= 0) { this.finish(); return; }
    this.updatePlayer(dt); for (const b of this.bodies) if (b.isBot) this.updateBot(b, dt);
    for (let i = 0; i < this.bodies.length; i++) for (let j = i + 1; j < this.bodies.length; j++) {
      const p = this.bodies[i], q = this.bodies[j]; if (p.dead || q.dead) continue;
      const dx = q.pos.x - p.pos.x, dz = q.pos.z - p.pos.z, d = Math.hypot(dx, dz);
      if (d < 0.8 && d > 0.001 && Math.abs(q.pos.y - p.pos.y) < 1.7) { const k = (0.8 - d) / 2 / d; p.pos.x -= dx * k; p.pos.z -= dz * k; q.pos.x += dx * k; q.pos.z += dz * k; }
    }
    this.updateShots(dt); this.updatePickups(dt);
    this.hurt = Math.max(0, this.hurt - dt * 1.1); if (this.hurt === 0) this.hurtDir = null;
    this.emitHud(dt);
    if (this.scoreboard && (this.scoreT -= dt) <= 0) { this.scoreT = 0.5; this.emitScore(); }
  }
  rows(): ScoreRow[] { return this.bodies.map(b => ({ name: b.name, frags: b.frags, deaths: b.deaths, you: b === this.player, color: b.color, skill: b.skill })).sort((a, b) => b.frags - a.frags || a.deaths - b.deaths); }
  emitScore() { this.emit({ type: 'score', rows: this.rows() }); }
  emitHud(dt: number) {
    if ((this.hudT -= dt) > 0) return; this.hudT = 0.07;
    const p = this.player, w = this.cw(p), a = p.ammo[w.id] ?? { mag: 0, reserve: 0 }; const rows = this.rows(); const place = rows.findIndex(r => r.you) + 1;
    const leader = rows[0].you ? rows[1] : rows[0];
    this.emit({ type: 'hud', hud: {
      hp: Math.max(0, Math.ceil(p.hp)), armor: Math.ceil(p.armor), weapon: w.name, cls: w.cls, color: w.color, mag: a.mag, reserve: a.reserve, reload: p.reloadT > 0 ? 1 - p.reloadT / w.reload : 0,
      slots: p.inv.map((id, i) => ({ id, name: WEAPONS[id].name, active: i === p.cur })), frags: p.frags, place, players: rows.length, leader: leader?.name ?? '', leaderFrags: leader?.frags ?? 0,
      fragLimit: this.cfg.fragLimit, timeLeft: Math.max(0, this.timeLeft), quad: p.quad, haste: p.haste, dead: p.dead, killer: p.killer, hurt: this.hurt, hurtDir: this.hurtDir, hitAt: this.hitAt, killAt: this.killAt, head: this.headHit,
      zoom: this.zoom, scoped: this.zoom && w.scope, countdown: Math.max(0, this.countdown), spread: this.spreadOf(p, w), dash: p.dashCd <= 0 ? 1 : 1 - p.dashCd / 1.4, streak: p.streak, sprint: !!this.keys.ShiftLeft,
    } });
  }
  finish() {
    if (this.ended) return; this.ended = true;
    const rows = this.rows(); const place = rows.findIndex(r => r.you) + 1; const you = rows[place - 1];
    audio.play(place === 1 ? 'bigBoom' : 'playerDeath', { volume: 0.7 });
    if (document.pointerLockElement) document.exitPointerLock(); this.active = false; audio.suspend(false);
    const skill = this.cfg.bots.length ? this.cfg.bots.reduce((s, b) => s + b.skill, 0) / this.cfg.bots.length : 0;
    this.emit({ type: 'end', rows, place, players: rows.length, you, bestStreak: this.player.bestStreak, skill, map: this.map.name });
  }
  dispose() {
    cancelAnimationFrame(this.raf); this.cleanup.forEach(f => f());
    if (document.pointerLockElement === this.canvas) document.exitPointerLock();
    this.scene.traverse(o => { if (o.isMesh || o.isInstancedMesh) o.geometry?.dispose?.(); });
    this.scene.environment?.dispose?.(); (this.scene.background as any)?.dispose?.();
    this.renderer.dispose(); this.composer.dispose?.();
  }
}
