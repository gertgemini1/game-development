import { WEAPONS, STARTERS, priceOf } from './weapons';

/** Progress shared by guests (kept on the device) and signed-in players (kept in the database). */
export interface Profile { callsign: string; credits: number; owned: number[]; equipped: number; matches: number; wins: number; frags: number; deaths: number; bestStreak: number }
export const freshProfile = (callsign = 'Rookie'): Profile => ({ callsign, credits: 1000, owned: [...STARTERS], equipped: STARTERS[2], matches: 0, wins: 0, frags: 0, deaths: 0, bestStreak: 0 });

export interface MatchReport { place: number; players: number; frags: number; deaths: number; bestStreak: number; skill: number }
export const SKILLS = [
  { id: 'recruit', label: 'Recruit', pay: 0.7 }, { id: 'soldier', label: 'Soldier', pay: 1 }, { id: 'veteran', label: 'Veteran', pay: 1.35 },
  { id: 'nightmare', label: 'Nightmare', pay: 1.8 }, { id: 'godlike', label: 'Godlike', pay: 2.4 },
] as const;

/** Pays out a finished match. A win also unlocks the cheapest weapon you don't own yet. */
export function applyMatch(p: Profile, r: MatchReport): { credits: number; reward: number | null } {
  const frags = Math.max(0, Math.min(200, Math.round(r.frags)));
  const won = r.place === 1 && r.players > 1;
  const placeBonus = r.players > 1 ? Math.round(400 * (1 - (r.place - 1) / (r.players - 1))) : 0;
  const skill = SKILLS[Math.max(0, Math.min(SKILLS.length - 1, Math.round(r.skill)))].pay;
  const credits = Math.round((frags * 40 + placeBonus + (won ? 600 : 80)) * skill);
  p.credits += credits; p.matches += 1; p.frags += frags; p.deaths += Math.max(0, Math.round(r.deaths));
  p.bestStreak = Math.max(p.bestStreak, Math.min(200, Math.round(r.bestStreak)));
  let reward: number | null = null;
  if (won) {
    p.wins += 1;
    const pool = WEAPONS.filter(w => !p.owned.includes(w.id)).sort((a, b) => a.tier - b.tier);
    const lowest = pool[0]?.tier;
    const options = pool.filter(w => w.tier === lowest);
    if (options.length) { reward = options[Math.floor(Math.random() * options.length)].id; p.owned.push(reward); }
  }
  return { credits, reward };
}

export function buy(p: Profile, i: number): string | null {
  if (!WEAPONS[i]) return 'No such weapon';
  if (p.owned.includes(i)) return 'Already owned';
  if (p.credits < priceOf(i)) return 'Not enough credits';
  p.credits -= priceOf(i); p.owned.push(i); return null;
}
