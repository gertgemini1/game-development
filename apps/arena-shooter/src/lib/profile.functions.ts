import { z } from 'zod';
import { signedInFn, ZiteError } from 'zitejs/start';
import { zite } from 'zitejs/db';
import { applyMatch, buy, freshProfile, type Profile } from '../game/economy';
import { WEAPONS } from '../game/weapons';

type Row = Awaited<ReturnType<typeof zite.playerProfiles.findOne>>;

function toProfile(row: NonNullable<Row>): Profile & { id: string } {
  let owned: number[] = [];
  try { owned = JSON.parse(row.ownedWeapons ?? '[]'); } catch { owned = []; }
  const base = freshProfile();
  owned = [...new Set([...base.owned, ...owned.filter(i => Number.isInteger(i) && WEAPONS[i])])];
  const equipped = owned.includes(row.equippedWeapon ?? -1) ? row.equippedWeapon! : base.equipped;
  return {
    id: row.id, callsign: row.callsign || 'Rookie', credits: row.credits ?? base.credits, owned, equipped,
    matches: row.matches ?? 0, wins: row.wins ?? 0, frags: row.frags ?? 0, deaths: row.deaths ?? 0, bestStreak: row.bestStreak ?? 0,
  };
}
const toRecord = (p: Profile) => ({
  callsign: p.callsign, credits: p.credits, ownedWeapons: JSON.stringify(p.owned), equippedWeapon: p.equipped,
  matches: p.matches, wins: p.wins, frags: p.frags, deaths: p.deaths, bestStreak: p.bestStreak,
});

async function loadOrCreate(user: { id: string; firstName?: string | null; name?: string | null }) {
  const { records } = await zite.playerProfiles.findAll({ filters: { player: user.id }, limit: 1 });
  if (records[0]) return toProfile(records[0]);
  const fresh = freshProfile((user.firstName || user.name || 'Rookie').slice(0, 20));
  const { records: made } = await zite.playerProfiles.bulkCreate({ records: [{ ...toRecord(fresh), player: user.id }], matchOn: ['player'] });
  return toProfile(made[0]);
}
async function save(p: Profile & { id: string }) {
  await zite.playerProfiles.update({ id: p.id, record: toRecord(p) });
  const { id: _id, ...rest } = p; return rest as Profile;
}

export const getMyProfile = signedInFn({ method: 'GET', description: "Loads the signed-in player's progress, creating it on first visit" })
  .handler(async ({ context }) => { const { id: _id, ...p } = await loadOrCreate(context.user); return p as Profile; });

export const recordMatch = signedInFn({ method: 'POST', description: 'Pays out a finished match and saves the result to the player profile' })
  .validator(z.object({ place: z.number().int().min(1).max(12), players: z.number().int().min(1).max(12), frags: z.number().min(0).max(200), deaths: z.number().min(0).max(500), bestStreak: z.number().min(0).max(200), skill: z.number().min(0).max(4) }))
  .handler(async ({ data, context }) => {
    const p = await loadOrCreate(context.user);
    const result = applyMatch(p, data);
    return { ...result, profile: await save(p) };
  });

export const buyWeapon = signedInFn({ method: 'POST', description: 'Buys a weapon in the armory with credits' })
  .validator(z.object({ weapon: z.number().int() }))
  .handler(async ({ data, context }) => {
    const p = await loadOrCreate(context.user);
    const err = buy(p, data.weapon); if (err) throw new ZiteError('BAD_REQUEST', err);
    p.equipped = data.weapon; return save(p);
  });

export const equipWeapon = signedInFn({ method: 'POST', description: 'Sets the primary weapon the player spawns with' })
  .validator(z.object({ weapon: z.number().int() }))
  .handler(async ({ data, context }) => {
    const p = await loadOrCreate(context.user);
    if (!p.owned.includes(data.weapon)) throw new ZiteError('BAD_REQUEST', "You don't own that weapon");
    p.equipped = data.weapon; return save(p);
  });

export const setCallsign = signedInFn({ method: 'POST', description: "Renames the player's in-game callsign" })
  .validator(z.object({ callsign: z.string().trim().min(2, { error: 'At least 2 characters' }).max(20) }))
  .handler(async ({ data, context }) => {
    const p = await loadOrCreate(context.user); p.callsign = data.callsign; return save(p);
  });
