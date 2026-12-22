import type { BotConfig, Quality } from './arena';
import { MAPS } from './maps';
import { HEROES } from './characters';

export interface Settings { quality: Quality; sens: number; fov: number; hero: number; mapId: string; bots: BotConfig[]; fragLimit: number; timeLimit: number }
export const BOT_NAMES = ['Viper', 'Hex', 'Brutus', 'Kestrel', 'Mako', 'Onyx', 'Razor', 'Specter', 'Tank', 'Wolfe', 'Jinx', 'Cobra', 'Rook', 'Havoc', 'Siren', 'Blitz', 'Ghoul', 'Torque', 'Vandal', 'Nyx', 'Crow', 'Diesel', 'Sledge', 'Fang'];
export const MAX_PLAYERS = 12;
export const randomBot = (taken: string[], skill = 1): BotConfig => {
  const free = BOT_NAMES.filter(n => !taken.includes(n));
  return { name: free[Math.floor(Math.random() * free.length)] ?? `Bot ${taken.length + 1}`, hero: Math.floor(Math.random() * HEROES.length), skill };
};
function defaults(): Settings {
  const bots: BotConfig[] = []; for (let i = 0; i < 5; i++) bots.push(randomBot(bots.map(b => b.name), 1));
  return { quality: 'high', sens: 0.0022, fov: 78, hero: 0, mapId: MAPS[0].id, bots, fragLimit: 25, timeLimit: 600 };
}
export function loadSettings(): Settings {
  try { const s = { ...defaults(), ...JSON.parse(localStorage.getItem('as-settings') ?? '{}') }; s.bots = s.bots.slice(0, MAX_PLAYERS - 1); return s; } catch { return defaults(); }
}
export const saveSettings = (s: Settings) => localStorage.setItem('as-settings', JSON.stringify(s));
