import { useMemo, useState } from 'react';
import { ArrowLeft, Check, Lock, Search } from 'lucide-react';
import { toast } from 'sonner';
import type { UseMutationResult } from '@tanstack/react-query';
import { Button } from '@project/components/ui/button';
import { Input } from '@project/components/ui/input';
import { CLASSES, WEAPONS, dpsOf, priceOf, type WClass } from '../game/weapons';
import type { Profile } from '../game/economy';
import { GunPreview } from './GunPreview';

interface Props { profile: Profile | null; act: UseMutationResult<Profile, Error, { kind: 'buy' | 'equip' | 'rename'; weapon?: number; name?: string }>; signedIn: boolean; onBack: () => void }
const maxDps = Math.max(...WEAPONS.map(dpsOf));

export function Armory({ profile, act, signedIn, onBack }: Props) {
  const [cls, setCls] = useState<WClass | 'All'>('All'); const [q, setQ] = useState(''); const [sel, setSel] = useState(profile?.equipped ?? 0);
  const list = useMemo(() => WEAPONS.filter(w => (cls === 'All' || w.cls === cls) && w.name.toLowerCase().includes(q.toLowerCase())), [cls, q]);
  if (!profile) return null;
  const w = WEAPONS[sel]; const owned = profile.owned.includes(sel); const price = priceOf(sel);
  const run = (kind: 'buy' | 'equip') => act.mutate({ kind, weapon: sel }, { onSuccess: () => toast.success(kind === 'buy' ? `${w.name} unlocked and equipped` : `${w.name} equipped`), onError: e => toast.error(e.message) });
  return (
    <div className="mx-auto flex max-w-7xl flex-col px-4 py-6 sm:px-8 lg:h-screen">
      <header className="flex flex-wrap items-center justify-between gap-3">
        <Button variant="ghost" onClick={onBack}><ArrowLeft className="mr-2 h-4 w-4" /> Menu</Button>
        <h1 className="font-display text-3xl uppercase">Armory</h1>
        <div className="font-display text-xl text-primary">{profile.credits.toLocaleString()} CR</div>
      </header>
      {!signedIn && <p className="mt-2 text-center text-xs text-muted-foreground">Playing as a guest: unlocks are saved on this device only. Sign in from the menu to keep them in your account.</p>}
      <div className="mt-4 grid min-h-0 flex-1 gap-5 lg:grid-cols-[360px_1fr]">
        <div className="flex min-h-0 flex-col rounded-md border bg-card">
          <div className="space-y-2 border-b p-3">
            <div className="relative"><Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" /><Input placeholder="Search weapons" value={q} onChange={e => setQ(e.target.value)} className="pl-8" /></div>
            <div className="flex flex-wrap gap-1">{(['All', ...CLASSES] as const).map(c => <button key={c} onClick={() => setCls(c)} className={`rounded px-2 py-0.5 text-xs ${c === cls ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground hover:text-foreground'}`}>{c}</button>)}</div>
          </div>
          <div className="max-h-[50vh] min-h-0 flex-1 overflow-y-auto lg:max-h-none">
            {list.map(x => { const own = profile.owned.includes(x.id); return (
              <button key={x.id} onClick={() => setSel(x.id)} className={`flex w-full items-center gap-3 border-b border-border/50 px-3 py-2 text-left transition ${x.id === sel ? 'bg-accent' : 'hover:bg-muted/60'}`}>
                <span className="h-6 w-1 rounded" style={{ background: x.color }} />
                <span className="min-w-0 flex-1"><span className="block truncate font-medium">{x.name}</span><span className="text-xs text-muted-foreground">{x.cls} · Tier {x.tier}</span></span>
                {profile.equipped === x.id ? <Check className="h-4 w-4 text-primary" /> : own ? null : <span className="flex items-center gap-1 text-xs text-muted-foreground"><Lock className="h-3 w-3" />{priceOf(x.id).toLocaleString()}</span>}
              </button>
            ); })}
          </div>
        </div>
        <div className="flex min-h-0 flex-col overflow-hidden rounded-md border bg-gradient-to-b from-card to-background">
          <div className="relative h-64 shrink-0 sm:h-80 lg:flex-1"><GunPreview id={sel} /><div className="pointer-events-none absolute left-5 top-4"><div className="text-xs uppercase tracking-[0.3em] text-primary">{w.cls}</div><div className="font-display text-4xl uppercase">{w.name}</div></div></div>
          <div className="grid gap-5 border-t p-5 md:grid-cols-[1fr_auto]">
            <div>
              <p className="text-muted-foreground">{w.blurb}</p>
              <div className="mt-4 grid grid-cols-2 gap-x-6 gap-y-2 sm:grid-cols-4">
                <Bar label="Damage" v={Math.min(1, (w.dmg * w.pellets) / 200)} text={`${w.dmg}${w.pellets > 1 ? `×${w.pellets}` : ''}`} />
                <Bar label="Fire rate" v={Math.min(1, w.rpm / 1500)} text={`${w.rpm} rpm`} />
                <Bar label="DPS" v={dpsOf(w) / maxDps} text={String(Math.round(dpsOf(w)))} />
                <Bar label="Range" v={Math.min(1, w.range / 150)} text={`${w.range}m`} />
                <Bar label="Magazine" v={Math.min(1, w.mag / 150)} text={String(w.mag)} />
                <Bar label="Mobility" v={w.move} text={`${Math.round(w.move * 100)}%`} />
                <Bar label="Accuracy" v={1 - Math.min(1, w.spread / 0.12)} text={w.scope ? 'Scoped' : w.zoom < 0.8 ? 'Optic' : 'Iron'} />
                <Bar label="Splash" v={(w.proj?.splash ?? 0) / 8} text={w.proj?.splash ? `${w.proj.splash}m` : '—'} />
              </div>
            </div>
            <div className="flex flex-col items-stretch justify-end gap-2 md:w-48">
              {owned ? (
                <Button size="lg" disabled={profile.equipped === sel || act.isPending} onClick={() => run('equip')}>{profile.equipped === sel ? 'Equipped' : 'Equip as primary'}</Button>
              ) : (
                <Button size="lg" disabled={profile.credits < price || act.isPending} onClick={() => run('buy')}>Unlock · {price.toLocaleString()} CR</Button>
              )}
              {!owned && profile.credits < price && <p className="text-center text-xs text-muted-foreground">Need {(price - profile.credits).toLocaleString()} more credits</p>}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
const Bar = ({ label, v, text }: { label: string; v: number; text: string }) => (
  <div><div className="flex justify-between text-xs"><span className="uppercase tracking-wider text-muted-foreground">{label}</span><span className="font-mono">{text}</span></div><div className="mt-1 h-1.5 rounded bg-muted"><div className="h-full rounded bg-primary" style={{ width: `${Math.max(3, Math.min(100, v * 100))}%` }} /></div></div>
);
