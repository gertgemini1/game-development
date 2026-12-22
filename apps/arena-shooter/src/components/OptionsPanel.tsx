import { useState } from 'react';
import { ArrowLeft } from 'lucide-react';
import { Button } from '@project/components/ui/button';
import { Slider } from '@project/components/ui/slider';
import { audio, CATEGORIES } from '../game/audio';
import type { Settings } from '../game/settings';
import type { Quality } from '../game/arena';

const QUALITY: { id: Quality; label: string; hint: string }[] = [
  { id: 'ultra', label: 'Ultra', hint: 'Ambient occlusion, 4K shadows, MSAA' }, { id: 'high', label: 'High', hint: 'MSAA, 2K shadows, bloom' },
  { id: 'medium', label: 'Medium', hint: 'SMAA, native resolution' }, { id: 'low', label: 'Low', hint: 'For laptops and older GPUs' },
];
export const CONTROLS: [string, string][] = [
  ['W A S D', 'Move'], ['Mouse', 'Aim'], ['Left click', 'Fire'], ['Middle click', 'Zoom / scope'], ['Wheel · 1–6', 'Switch weapon'], ['Left Shift', 'Sprint'],
  ['Space · Right click', 'Jump (again in mid-air to double jump)'], ['Q', 'Dash'], ['R', 'Reload'], ['Tab', 'Scoreboard'], ['Esc', 'Pause'],
];

export function OptionsPanel({ settings, setSettings, onBack }: { settings: Settings; setSettings: (s: Settings) => void; onBack?: () => void }) {
  const [vol, setVol] = useState({ ...audio.volumes }); const s = settings;
  return (
    <div className="mx-auto max-w-4xl px-4 py-6 sm:px-8">
      {onBack && <header className="mb-6 flex items-center justify-between"><Button variant="ghost" onClick={onBack}><ArrowLeft className="mr-2 h-4 w-4" /> Menu</Button><h1 className="font-display text-3xl uppercase">Options</h1><span className="w-20" /></header>}
      <div className="grid gap-6 md:grid-cols-2">
        <section className="space-y-5 rounded-md border bg-card p-5">
          <h2 className="font-display text-lg uppercase">Graphics</h2>
          <div className="grid grid-cols-2 gap-2">{QUALITY.map(q => (
            <button key={q.id} onClick={() => setSettings({ ...s, quality: q.id })} className={`rounded-md border p-3 text-left ${s.quality === q.id ? 'border-primary bg-accent' : 'hover:bg-muted'}`}><div className="font-display uppercase">{q.label}</div><div className="text-xs text-muted-foreground">{q.hint}</div></button>
          ))}</div>
          <Row label="Field of view" value={`${s.fov}°`}><Slider min={60} max={100} step={1} value={[s.fov]} onValueChange={([v]) => setSettings({ ...s, fov: v })} /></Row>
          <Row label="Mouse sensitivity" value={(s.sens * 1000).toFixed(1)}><Slider min={0.6} max={6} step={0.1} value={[s.sens * 1000]} onValueChange={([v]) => setSettings({ ...s, sens: v / 1000 })} /></Row>
          <p className="text-xs text-muted-foreground">Graphics changes apply from the next match.</p>
        </section>
        <section className="space-y-4 rounded-md border bg-card p-5">
          <h2 className="font-display text-lg uppercase">Audio</h2>
          {CATEGORIES.map(c => (
            <Row key={c.id} label={c.label} value={`${Math.round(vol[c.id] * 100)}%`}><Slider min={0} max={1} step={0.05} value={[vol[c.id]]} onValueChange={([v]) => { audio.setVolume(c.id, v); setVol({ ...audio.volumes }); }} /></Row>
          ))}
        </section>
        <section className="rounded-md border bg-card p-5 md:col-span-2">
          <h2 className="mb-3 font-display text-lg uppercase">Controls</h2>
          <div className="grid gap-x-8 gap-y-1.5 sm:grid-cols-2">{CONTROLS.map(([k, v]) => <div key={k} className="flex justify-between gap-4 border-b border-border/50 py-1 text-sm"><span className="font-mono text-primary">{k}</span><span className="text-right text-muted-foreground">{v}</span></div>)}</div>
        </section>
      </div>
    </div>
  );
}
const Row = ({ label, value, children }: { label: string; value: string; children: React.ReactNode }) => <div><div className="mb-2 flex justify-between text-sm"><span>{label}</span><span className="font-mono text-muted-foreground">{value}</span></div>{children}</div>;
