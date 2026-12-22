import { useEffect, useRef, useState } from 'react';
import { Button } from '@project/components/ui/button';
import { Progress } from '@project/components/ui/progress';
import { Arena, type ArenaEvent, type FeedItem, type Hud, type ScoreRow } from '../game/arena';
import { HEROES } from '../game/characters';
import { mapById } from '../game/maps';
import type { MatchReport, Profile } from '../game/economy';
import type { Settings } from '../game/settings';
import { HudView, Scoreboard } from './Hud';
import { EndScreen } from './EndScreen';
import { CONTROLS } from './OptionsPanel';
import { MapThumb } from './MapThumb';

type End = Extract<ArenaEvent, { type: 'end' }>;
interface Props { settings: Settings; profile: Profile; record: (r: MatchReport) => Promise<{ credits: number; reward: number | null }>; onQuit: () => void; onRematch: () => void }

export function Play({ settings, profile, record, onQuit, onRematch }: Props) {
  const canvas = useRef<HTMLCanvasElement>(null); const mini = useRef<HTMLCanvasElement>(null); const arena = useRef<Arena | null>(null);
  const [load, setLoad] = useState({ progress: 0, label: 'Preparing' }); const [ready, setReady] = useState(false); const [err, setErr] = useState('');
  const [hud, setHud] = useState<Hud | null>(null); const [feed, setFeed] = useState<(FeedItem & { at: number })[]>([]); const [toasts, setToasts] = useState<{ id: number; text: string; tone: string }[]>([]);
  const [locked, setLocked] = useState(false); const [started, setStarted] = useState(false); const [score, setScore] = useState<ScoreRow[]>([]); const [end, setEnd] = useState<End | null>(null);
  const map = mapById(settings.mapId);
  useEffect(() => {
    let tid = 0;
    const a = new Arena(canvas.current!, { mapId: settings.mapId, bots: settings.bots, fragLimit: settings.fragLimit, timeLimit: settings.timeLimit, hero: settings.hero, callsign: profile.callsign, primary: profile.equipped, quality: settings.quality, sens: settings.sens, fov: settings.fov }, e => {
      if (e.type === 'loading') setLoad({ progress: e.progress, label: e.label });
      else if (e.type === 'ready') setReady(true);
      else if (e.type === 'hud') setHud(e.hud);
      else if (e.type === 'feed') setFeed(f => [...f.slice(-5), { ...e.item, at: Date.now() }]);
      else if (e.type === 'toast') { const id = ++tid; setToasts(t => [...t.slice(-2), { id, text: e.text, tone: e.tone }]); setTimeout(() => setToasts(t => t.filter(x => x.id !== id)), 2200); }
      else if (e.type === 'lock') { setLocked(e.locked); if (e.locked) setStarted(true); }
      else if (e.type === 'score') setScore(e.rows);
      else if (e.type === 'end') setEnd(e);
    });
    a.minimapCanvas = mini.current; arena.current = a;
    a.load().catch(x => { console.error(x); setErr('The battlefield failed to load. Check your connection and try again.'); });
    const clean = setInterval(() => setFeed(f => f.filter(x => Date.now() - x.at < 7000)), 1000);
    return () => { clearInterval(clean); a.dispose(); arena.current = null; };
  }, []);
  const deploy = () => arena.current?.lock();
  return (
    <div className="fixed inset-0 select-none overflow-hidden bg-black">
      <canvas ref={canvas} className="absolute inset-0 h-full w-full" onClick={() => !locked && ready && !end && deploy()} />
      <div className={`pointer-events-none absolute right-4 top-4 h-44 w-44 overflow-hidden rounded-full border-2 border-white/20 shadow-2xl sm:h-52 sm:w-52 ${ready && !end ? '' : 'hidden'}`}><canvas ref={mini} width={260} height={260} className="h-full w-full" /></div>
      {ready && hud && !end && <HudView hud={hud} feed={feed} toasts={toasts} />}
      {score.length > 0 && !end && <Scoreboard rows={score} />}
      {!ready && !err && <Loading map={map.id} name={map.name} sub={map.sub} {...load} />}
      {err && <Overlay><p className="text-lg">{err}</p><Button onClick={onQuit} className="mt-4">Back to menu</Button></Overlay>}
      {ready && !locked && !end && (
        <Overlay>
          <h2 className="font-display text-5xl uppercase text-white">{started ? 'Paused' : map.name}</h2>
          <p className="mt-2 text-white/60">{started ? 'The match is frozen while you are away.' : `${settings.bots.length + 1} combatants · first to ${settings.fragLimit} frags · ${settings.timeLimit / 60} minutes`}</p>
          <div className="mt-6 grid max-w-xl grid-cols-2 gap-x-8 gap-y-1 text-left text-sm">{CONTROLS.map(([k, v]) => <div key={k} className="flex justify-between gap-3"><span className="font-mono text-primary">{k}</span><span className="text-right text-white/60">{v}</span></div>)}</div>
          <div className="mt-8 flex gap-3"><Button size="lg" onClick={deploy} className="font-display text-lg uppercase">{started ? 'Resume' : 'Click to deploy'}</Button><Button size="lg" variant="outline" onClick={onQuit}>Quit match</Button></div>
        </Overlay>
      )}
      {end && <EndScreen end={end} hero={HEROES[settings.hero]} record={record} onQuit={onQuit} onRematch={onRematch} />}
    </div>
  );
}
const Overlay = ({ children }: { children: React.ReactNode }) => <div className="absolute inset-0 z-20 flex flex-col items-center justify-center bg-black/65 p-6 text-center text-white backdrop-blur-sm">{children}</div>;

const TIPS = ['Middle-click a sniper rifle to look through its scope.', 'Jump again in mid-air to double jump onto ledges.', 'Glowing pads launch you onto rooftops and mesas.', 'Teleporter rings link distant corners of the map.', 'Quad Damage multiplies every hit by four. Fight over it.', 'Caves hide mega health and top-tier weapons.', 'Your own rockets hurt you less, so rocket-jump.'];
function Loading({ map, name, sub, progress, label }: { map: string; name: string; sub: string; progress: number; label: string }) {
  const [tip] = useState(() => TIPS[Math.floor(Math.random() * TIPS.length)]);
  return (
    <div className="absolute inset-0 z-30">
      <MapThumb id={map} /><div className="absolute inset-0 bg-gradient-to-t from-black via-black/60 to-black/20" />
      <div className="absolute inset-x-0 bottom-0 mx-auto max-w-3xl p-8 text-white">
        <div className="text-xs uppercase tracking-[0.4em] text-primary">Deploying to</div>
        <h2 className="font-display text-6xl uppercase">{name}</h2><p className="text-white/70">{sub}</p>
        <Progress value={progress * 100} className="mt-6 h-1.5" />
        <div className="mt-2 flex justify-between text-sm text-white/60"><span>{label}…</span><span>{Math.round(progress * 100)}%</span></div>
        <p className="mt-6 text-sm text-white/50">Tip: {tip}</p>
      </div>
    </div>
  );
}
