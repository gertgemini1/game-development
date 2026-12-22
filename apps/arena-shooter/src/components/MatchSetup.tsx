import { ArrowLeft, Dices, Plus, Trash2, Users, Swords } from 'lucide-react';
import { Button } from '@project/components/ui/button';
import { Input } from '@project/components/ui/input';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@project/components/ui/select';
import { MAPS } from '../game/maps';
import { HEROES } from '../game/characters';
import { SKILLS, type Profile } from '../game/economy';
import { WEAPONS } from '../game/weapons';
import { MAX_PLAYERS, randomBot, type Settings } from '../game/settings';
import type { BotConfig } from '../game/arena';
import { MapThumb } from './MapThumb';

interface Props { settings: Settings; setSettings: (s: Settings) => void; profile: Profile | null; onBack: () => void; onStart: () => void; onEquip: (w: number) => void }
const SKILL_COLORS = ['text-emerald-400', 'text-sky-400', 'text-yellow-400', 'text-orange-500', 'text-red-500'];

export function MatchSetup({ settings, setSettings, profile, onBack, onStart, onEquip }: Props) {
  const s = settings; const up = (p: Partial<Settings>) => setSettings({ ...s, ...p });
  const setBot = (i: number, p: Partial<BotConfig>) => up({ bots: s.bots.map((b, j) => (j === i ? { ...b, ...p } : b)) });
  const addBot = () => s.bots.length < MAX_PLAYERS - 1 && up({ bots: [...s.bots, randomBot(s.bots.map(b => b.name), s.bots.at(-1)?.skill ?? 1)] });
  const fill = () => { const bots = [...s.bots]; while (bots.length < MAX_PLAYERS - 1) bots.push(randomBot(bots.map(b => b.name), bots.at(-1)?.skill ?? 1)); up({ bots }); };
  const map = MAPS.find(m => m.id === s.mapId) ?? MAPS[0];
  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-8">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <Button variant="ghost" onClick={onBack}><ArrowLeft className="mr-2 h-4 w-4" /> Menu</Button>
        <h1 className="font-display text-3xl uppercase tracking-wide">Deploy</h1>
        <Button size="lg" onClick={onStart} className="font-display text-lg uppercase"><Swords className="mr-2 h-5 w-5" /> Start match</Button>
      </header>
      <section className="mt-6">
        <h2 className="mb-3 font-display text-lg uppercase text-muted-foreground">Battlefield</h2>
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
          {MAPS.map(m => (
            <button key={m.id} onClick={() => up({ mapId: m.id })} className={`group relative aspect-[16/10] overflow-hidden rounded-md border-2 text-left transition ${m.id === s.mapId ? 'border-primary shadow-lg shadow-primary/20' : 'border-transparent opacity-80 hover:opacity-100'}`}>
              <MapThumb id={m.id} className="transition-transform duration-500 group-hover:scale-105" />
              <div className="absolute inset-0 bg-gradient-to-t from-black/90 via-black/20 to-transparent" />
              <div className="absolute bottom-0 p-2.5"><div className="font-display text-base uppercase leading-tight text-white">{m.name}</div><div className="text-[11px] uppercase tracking-wider text-white/60">{m.indoor ? 'Indoor' : 'Outdoor'} · {m.size}m</div></div>
            </button>
          ))}
        </div>
        <p className="mt-3 text-sm text-muted-foreground"><span className="font-semibold text-foreground">{map.name}:</span> {map.sub}</p>
      </section>
      <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_340px]">
        <section>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-lg uppercase text-muted-foreground"><Users className="mr-2 inline h-4 w-4" />Combatants · {s.bots.length + 1}/{MAX_PLAYERS}</h2>
            <div className="flex gap-2">
              <Button size="sm" variant="outline" onClick={fill} disabled={s.bots.length >= MAX_PLAYERS - 1}>Fill to 12</Button>
              <Button size="sm" onClick={addBot} disabled={s.bots.length >= MAX_PLAYERS - 1}><Plus className="mr-1 h-4 w-4" /> Add bot</Button>
            </div>
          </div>
          <div className="space-y-2">
            {s.bots.length === 0 && <div className="rounded-md border border-dashed p-6 text-center text-muted-foreground">No bots yet. Add at least one opponent.</div>}
            {s.bots.map((b, i) => (
              <div key={i} className="flex flex-wrap items-center gap-2 rounded-md border bg-card p-2">
                <span className="h-8 w-1.5 rounded-full" style={{ background: HEROES[b.hero].accent }} />
                <Input value={b.name} maxLength={16} onChange={e => setBot(i, { name: e.target.value })} className="h-9 w-32 min-w-0" aria-label="Bot name" />
                <Select value={String(b.hero)} onValueChange={v => setBot(i, { hero: Number(v) })}>
                  <SelectTrigger className="h-9 w-44"><SelectValue /></SelectTrigger>
                  <SelectContent>{HEROES.map((h, j) => <SelectItem key={j} value={String(j)}>{h.name} · {h.title}</SelectItem>)}</SelectContent>
                </Select>
                <Select value={String(b.skill)} onValueChange={v => setBot(i, { skill: Number(v) })}>
                  <SelectTrigger className={`h-9 w-36 ${SKILL_COLORS[b.skill]}`}><SelectValue /></SelectTrigger>
                  <SelectContent>{SKILLS.map((k, j) => <SelectItem key={k.id} value={String(j)}>{k.label}</SelectItem>)}</SelectContent>
                </Select>
                <div className="ml-auto flex">
                  <Button size="icon" variant="ghost" aria-label="Randomise" onClick={() => setBot(i, { ...randomBot(s.bots.filter((_, j) => j !== i).map(x => x.name), b.skill) })}><Dices className="h-4 w-4" /></Button>
                  <Button size="icon" variant="ghost" aria-label="Remove" onClick={() => up({ bots: s.bots.filter((_, j) => j !== i) })}><Trash2 className="h-4 w-4 text-destructive" /></Button>
                </div>
              </div>
            ))}
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-2 text-sm text-muted-foreground">Set all to:
            {SKILLS.map((k, j) => <Button key={k.id} size="sm" variant="outline" className={SKILL_COLORS[j]} onClick={() => up({ bots: s.bots.map(b => ({ ...b, skill: j })) })}>{k.label}</Button>)}
          </div>
        </section>
        <aside className="space-y-5 rounded-md border bg-card p-4">
          <Field label="Your character">
            <Select value={String(s.hero)} onValueChange={v => up({ hero: Number(v) })}>
              <SelectTrigger><SelectValue /></SelectTrigger>
              <SelectContent>{HEROES.map((h, j) => <SelectItem key={j} value={String(j)}>{h.name} · {h.title}</SelectItem>)}</SelectContent>
            </Select>
          </Field>
          {profile && (
            <Field label="Primary weapon">
              <Select value={String(profile.equipped)} onValueChange={v => onEquip(Number(v))}>
                <SelectTrigger><SelectValue /></SelectTrigger>
                <SelectContent>{profile.owned.map(id => <SelectItem key={id} value={String(id)}>{WEAPONS[id].name} · {WEAPONS[id].cls}</SelectItem>)}</SelectContent>
              </Select>
            </Field>
          )}
          <Field label="Frag limit"><Choice values={[10, 25, 40, 60]} value={s.fragLimit} onChange={v => up({ fragLimit: v })} /></Field>
          <Field label="Time limit"><Choice values={[300, 600, 900, 1200]} format={v => `${v / 60} min`} value={s.timeLimit} onChange={v => up({ timeLimit: v })} /></Field>
          <p className="text-xs text-muted-foreground">Higher bot skill pays more credits. Win a match to unlock a new weapon.</p>
        </aside>
      </div>
    </div>
  );
}
const Field = ({ label, children }: { label: string; children: React.ReactNode }) => <div><div className="mb-1.5 text-xs uppercase tracking-wider text-muted-foreground">{label}</div>{children}</div>;
function Choice({ values, value, onChange, format = String }: { values: number[]; value: number; onChange: (v: number) => void; format?: (v: number) => string }) {
  return <div className="grid grid-cols-4 gap-1">{values.map(v => <Button key={v} size="sm" variant={v === value ? 'default' : 'outline'} onClick={() => onChange(v)}>{format(v)}</Button>)}</div>;
}
