import type { Sfx } from './weapons';

export type Category = 'master' | 'music' | 'weapons' | 'impacts' | 'voice' | 'interface';
export const CATEGORIES: { id: Category; label: string }[] = [
  { id: 'master', label: 'Master' }, { id: 'music', label: 'Music' }, { id: 'weapons', label: 'Weapons' },
  { id: 'impacts', label: 'Explosions & impacts' }, { id: 'voice', label: 'Deaths & pain' }, { id: 'interface', label: 'Pickups & UI' },
];
const DEFAULT_VOL: Record<Category, number> = { master: 0.9, music: 0.45, weapons: 0.7, impacts: 0.85, voice: 0.7, interface: 0.8 };
const SFX = {
  pistol: ['pistol.wav', 'weapons'], shot: ['shot1.wav', 'weapons'], shotgun: ['shotgun.wav', 'weapons'], lazer: ['lazer.wav', 'weapons'], blaster: ['blaster.mp3', 'weapons'], sword: ['sword.mp3', 'weapons'],
  explosion: ['explosion.mp3', 'impacts'], explode: ['explode1.wav', 'impacts'], hit: ['boss_hit.wav', 'impacts'], bigBoom: ['sentry_explode.wav', 'impacts'],
  death: ['alien_death1.wav', 'voice'], roar: ['growl10.mp3', 'voice'], playerDeath: ['player_death.wav', 'voice'], pickup: ['pickup.wav', 'interface'],
} as const;
export type SfxName = keyof typeof SFX;

/** Hard rock & metal by Kevin MacLeod (incompetech.com), CC BY 4.0. */
export const TRACKS = [
  { file: 'metalmania', title: 'Metalmania' }, { file: 'volatile_reaction', title: 'Volatile Reaction' }, { file: 'malicious', title: 'Malicious' },
  { file: 'movement_proposition', title: 'Movement Proposition' }, { file: 'exhilarate', title: 'Exhilarate' }, { file: 'rocket_power', title: 'Rocket Power' },
  { file: 'hitman', title: 'Hitman' }, { file: 'big_rock', title: 'Big Rock' },
];
const MENU_TRACK = 'big_rock';

function loadVolumes(): Record<Category, number> {
  try { return { ...DEFAULT_VOL, ...JSON.parse(localStorage.getItem('as-volumes') ?? '{}') }; } catch { return { ...DEFAULT_VOL }; }
}

export class AudioManager {
  ctx: AudioContext | null = null; master!: GainNode; buses = new Map<Category, GainNode>(); buffers = new Map<SfxName, AudioBuffer>();
  last = new Map<string, number>(); voices = 0; volumes = loadVolumes(); el: HTMLAudioElement | null = null; mode: 'menu' | 'battle' | null = null;
  queue: string[] = []; nowPlaying = ''; onTrack?: (t: string) => void; private loading: Promise<void> | null = null;

  init() { return (this.loading ??= this.setup()); }
  private async setup() {
    this.ctx = new AudioContext(); this.master = this.ctx.createGain();
    const comp = this.ctx.createDynamicsCompressor(); comp.threshold.value = -12; comp.ratio.value = 5;
    this.master.connect(comp).connect(this.ctx.destination);
    for (const c of ['weapons', 'impacts', 'voice', 'interface'] as Category[]) { const g = this.ctx.createGain(); g.connect(this.master); this.buses.set(c, g); }
    this.el = new Audio(); this.el.preload = 'auto'; this.el.addEventListener('ended', () => this.next());
    this.apply();
    await Promise.all((Object.entries(SFX) as [SfxName, readonly [string, Category]][]).map(async ([k, [f]]) => {
      try { const r = await fetch(`/assets/sfx/${f}`); this.buffers.set(k, await this.ctx!.decodeAudioData(await r.arrayBuffer())); } catch { /* missing sample stays silent */ }
    }));
  }
  async resume() { await this.init(); if (this.ctx?.state === 'suspended') await this.ctx.resume(); }
  setVolume(c: Category, v: number) { this.volumes[c] = v; localStorage.setItem('as-volumes', JSON.stringify(this.volumes)); this.apply(); }
  apply() {
    if (!this.ctx) return; this.master.gain.value = this.volumes.master;
    for (const [c, g] of this.buses) g.gain.value = this.volumes[c];
    if (this.el) this.el.volume = Math.min(1, this.volumes.master * this.volumes.music);
  }
  play(name: SfxName | Sfx, { volume = 1, rate = 1, jitter = 0.06, throttle = 0.03 } = {}) {
    if (!this.ctx) return; const buf = this.buffers.get(name as SfxName); if (!buf) return;
    const now = this.ctx.currentTime; if (now - (this.last.get(name) ?? -1) < throttle || this.voices > 32) return;
    this.last.set(name, now);
    const src = this.ctx.createBufferSource(); src.buffer = buf; src.playbackRate.value = rate * (1 + (Math.random() - 0.5) * 2 * jitter);
    const g = this.ctx.createGain(); g.gain.value = volume; src.connect(g).connect(this.buses.get(SFX[name as SfxName][1])!);
    this.voices++; src.onended = () => { this.voices--; }; src.start();
  }
  /** Low thump layered under heavy shots so big guns feel big. */
  thump(power: number) {
    if (!this.ctx) return; const t = this.ctx.currentTime; const o = this.ctx.createOscillator(); const g = this.ctx.createGain();
    o.type = 'sine'; o.frequency.setValueAtTime(110, t); o.frequency.exponentialRampToValueAtTime(38, t + 0.18);
    g.gain.setValueAtTime(0.5 * power, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.22);
    o.connect(g).connect(this.buses.get('weapons')!); o.start(t); o.stop(t + 0.25);
  }
  setMusic(mode: 'menu' | 'battle' | null) {
    if (!this.el || mode === this.mode) return; this.mode = mode;
    if (!mode) { this.el.pause(); return; }
    if (mode === 'menu') this.start(MENU_TRACK);
    else { this.queue = TRACKS.map(t => t.file).filter(f => f !== MENU_TRACK).sort(() => Math.random() - 0.5); this.next(); }
  }
  next() {
    if (this.mode === 'menu') { this.start(MENU_TRACK); return; }
    if (!this.queue.length) this.queue = TRACKS.map(t => t.file).sort(() => Math.random() - 0.5);
    this.start(this.queue.shift()!);
  }
  private start(file: string) {
    if (!this.el) return; this.el.src = `/assets/music/${file}.mp3`; this.nowPlaying = TRACKS.find(t => t.file === file)?.title ?? '';
    this.onTrack?.(this.nowPlaying); void this.el.play().catch(() => {});
  }
  suspend(paused: boolean) {
    if (!this.ctx) return; void (paused ? this.ctx.suspend() : this.ctx.resume());
    if (this.el && this.mode === 'battle') void (paused ? this.el.pause() : this.el.play().catch(() => {}));
  }
}
export const audio = new AudioManager();
