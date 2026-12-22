import { useEffect, useRef, useState } from 'react';
import { motion } from 'framer-motion';
import { Trophy } from 'lucide-react';
import { Button } from '@project/components/ui/button';
import type { ArenaEvent } from '../game/arena';
import type { Hero } from '../game/characters';
import type { MatchReport } from '../game/economy';
import { WEAPONS } from '../game/weapons';
import { Scoreboard } from './Hud';

type End = Extract<ArenaEvent, { type: 'end' }>;
interface Props { end: End; hero: Hero; record: (r: MatchReport) => Promise<{ credits: number; reward: number | null }>; onQuit: () => void; onRematch: () => void }

export function EndScreen({ end, record, onQuit, onRematch }: Props) {
  const [result, setResult] = useState<{ credits: number; reward: number | null } | null>(null); const [err, setErr] = useState(''); const sent = useRef(false);
  useEffect(() => {
    if (sent.current) return; sent.current = true;
    record({ place: end.place, players: end.players, frags: Math.max(0, end.you.frags), deaths: end.you.deaths, bestStreak: end.bestStreak, skill: end.skill })
      .then(setResult).catch(e => { console.error(e); setErr("Couldn't save this match. Your progress from it was lost."); });
  }, []);
  const won = end.place === 1;
  return (
    <div className="absolute inset-0 z-30 flex items-center justify-center overflow-y-auto bg-black/80 p-6 text-white backdrop-blur-md">
      <motion.div initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} className="flex w-full max-w-2xl flex-col items-center gap-6 text-center">
        <div>
          {won && <Trophy className="mx-auto h-14 w-14 text-yellow-400" />}
          <h2 className={`font-display text-6xl uppercase ${won ? 'text-primary' : ''}`}>{won ? 'Victory' : `${end.place}${['st', 'nd', 'rd'][end.place - 1] ?? 'th'} place`}</h2>
          <p className="text-white/60">{end.map} · {end.you.frags} frags · {end.you.deaths} deaths · best streak {end.bestStreak}</p>
        </div>
        <div className="relative h-[min(50vh,460px)] w-full"><Scoreboard rows={end.rows} /></div>
        <div className="min-h-[3rem]">
          {result ? (
            <div className="space-y-1"><div className="font-display text-3xl text-primary">+{result.credits.toLocaleString()} credits</div>
              {result.reward !== null && <div className="text-lg">Unlocked: <span className="font-semibold text-yellow-300">{WEAPONS[result.reward].name}</span></div>}</div>
          ) : err ? <p className="text-red-400">{err}</p> : <p className="text-white/50">Saving your service record…</p>}
        </div>
        <div className="flex gap-3"><Button size="lg" onClick={onRematch} className="font-display uppercase">Rematch</Button><Button size="lg" variant="outline" onClick={onQuit}>Main menu</Button></div>
      </motion.div>
    </div>
  );
}
