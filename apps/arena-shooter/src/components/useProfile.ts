import { useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { applyMatch, buy, freshProfile, type MatchReport, type Profile } from '../game/economy';
import { buyWeapon, equipWeapon, getMyProfile, recordMatch, setCallsign } from '../lib/profile.functions';

const KEY = 'as-guest-profile';
function loadLocal(): Profile {
  try { const p = JSON.parse(localStorage.getItem(KEY) ?? 'null'); return p ? { ...freshProfile(), ...p } : freshProfile('Guest'); } catch { return freshProfile('Guest'); }
}
const QK = ['playerProfiles', 'mine'];

/** Signed-in players keep progress in the database; guests keep it on this device. */
export function useProfile(signedIn: boolean) {
  const qc = useQueryClient();
  const q = useQuery({ queryKey: QK, queryFn: () => getMyProfile(), enabled: signedIn });
  const [local, setLocal] = useState<Profile>(loadLocal);
  const saveLocal = (p: Profile) => { localStorage.setItem(KEY, JSON.stringify(p)); setLocal(p); };
  const set = (p: Profile) => qc.setQueryData(QK, p);
  const m = useMutation({
    mutationFn: async (a: { kind: 'buy' | 'equip' | 'rename'; weapon?: number; name?: string }) => {
      if (!signedIn) {
        const p = structuredClone(local);
        if (a.kind === 'buy') { const err = buy(p, a.weapon!); if (err) throw new Error(err); p.equipped = a.weapon!; }
        if (a.kind === 'equip') p.equipped = a.weapon!;
        if (a.kind === 'rename') p.callsign = a.name!.slice(0, 20);
        saveLocal(p); return p;
      }
      const p = a.kind === 'buy' ? await buyWeapon({ data: { weapon: a.weapon! } }) : a.kind === 'equip' ? await equipWeapon({ data: { weapon: a.weapon! } }) : await setCallsign({ data: { callsign: a.name! } });
      set(p); return p;
    },
  });
  async function record(r: MatchReport) {
    if (!signedIn) { const p = structuredClone(local); const res = applyMatch(p, r); saveLocal(p); return res; }
    const res = await recordMatch({ data: r }); set(res.profile); return res;
  }
  return { profile: signedIn ? q.data ?? null : local, loading: signedIn && q.isLoading, error: q.error, act: m, record };
}
