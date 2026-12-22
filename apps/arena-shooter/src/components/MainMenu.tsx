import { useState } from 'react';
import { motion } from 'framer-motion';
import { Crosshair, LogIn, LogOut, Settings2, Swords, Trophy, Warehouse, Pencil, Check } from 'lucide-react';
import { Button } from '@project/components/ui/button';
import { Input } from '@project/components/ui/input';
import type { Profile } from '../game/economy';
import { WEAPON_COUNT } from '../game/weapons';
import { MAPS } from '../game/maps';

interface Props {
  auth: { user: { firstName?: string | null; email: string } | null; signIn: () => void; signOut: () => void };
  profile: Profile | null; loading: boolean; onRename: (n: string) => void; go: (p: 'setup' | 'armory' | 'options') => void;
}

export function MainMenu({ auth, profile, loading, onRename, go }: Props) {
  return (
    <div className="relative min-h-screen">
      <img src="https://images.fillout.com/963271/kwoeqjwlm7/generated-images/fQsrVS1dU8bEJEUraXGVJ6/img_iXyRi-dSkNIxTEvH.jpg" alt="" className="absolute inset-0 h-full w-full object-cover" />
      <div className="absolute inset-0 bg-gradient-to-r from-black/95 via-black/70 to-black/10" />
      <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-transparent to-black/40" />
      <div className="grain absolute inset-0" />
      <div className="relative z-10 flex min-h-screen flex-col justify-between gap-10 px-6 py-8 sm:px-12 lg:px-20">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-2 text-sm uppercase tracking-[0.3em] text-white/60"><Crosshair className="h-4 w-4 text-primary" /> Deathmatch · up to 12 players</div>
          <AccountChip auth={auth} />
        </header>
        <motion.main initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 0.7, ease: 'easeOut' }} className="max-w-xl">
          <p className="font-display text-sm uppercase tracking-[0.5em] text-primary">Arena</p>
          <h1 className="font-display text-6xl font-bold uppercase leading-[0.9] text-white sm:text-8xl">Iron<br />Reckoning</h1>
          <p className="mt-5 max-w-md text-lg text-white/70">{WEAPON_COUNT} weapons. {MAPS.length} vast battlefields. Eleven bots that fight dirty. Last one standing collects.</p>
          <nav className="mt-10 flex max-w-sm flex-col gap-3">
            <MenuButton primary icon={<Swords className="h-5 w-5" />} label="Deploy" hint="Pick a map and set up the bots" onClick={() => go('setup')} disabled={!profile} />
            <MenuButton icon={<Warehouse className="h-5 w-5" />} label="Armory" hint={profile ? `${profile.owned.length} of ${WEAPON_COUNT} weapons unlocked` : 'Loading…'} onClick={() => go('armory')} disabled={!profile} />
            <MenuButton icon={<Settings2 className="h-5 w-5" />} label="Options" hint="Graphics, mouse, audio, controls" onClick={() => go('options')} />
          </nav>
        </motion.main>
        <footer className="flex flex-wrap items-end justify-between gap-6">
          {profile ? <ProfileCard profile={profile} onRename={onRename} guest={!auth.user} /> : <div className="text-white/50">{loading ? 'Loading your service record…' : ''}</div>}
          <p className="max-w-xs text-right text-xs text-white/40">Music: Kevin MacLeod (incompetech.com), CC BY 4.0. Models &amp; textures: Poly Haven (CC0). Characters: three.js / Mixamo.</p>
        </footer>
      </div>
    </div>
  );
}

function MenuButton({ icon, label, hint, onClick, primary, disabled }: { icon: React.ReactNode; label: string; hint: string; onClick: () => void; primary?: boolean; disabled?: boolean }) {
  return (
    <button disabled={disabled} onClick={onClick} className={`group flex items-center gap-4 rounded-md border px-5 py-4 text-left transition-all disabled:opacity-50 ${primary ? 'border-primary bg-primary text-primary-foreground hover:brightness-110' : 'border-white/15 bg-black/40 text-white backdrop-blur hover:border-primary/70 hover:bg-black/60'}`}>
      {icon}
      <span className="flex-1"><span className="block font-display text-2xl uppercase">{label}</span><span className={`block text-sm ${primary ? 'text-primary-foreground/75' : 'text-white/55'}`}>{hint}</span></span>
      <span className="font-display text-xl transition-transform group-hover:translate-x-1">→</span>
    </button>
  );
}

function AccountChip({ auth }: { auth: Props['auth'] }) {
  if (!auth.user) return <Button onClick={auth.signIn} variant="outline" className="border-white/20 bg-black/40 text-white"><LogIn className="mr-2 h-4 w-4" /> Sign in to save progress</Button>;
  return (
    <div className="flex items-center gap-3 rounded-md border border-white/15 bg-black/40 px-3 py-2 text-sm text-white backdrop-blur">
      <span className="max-w-[12rem] truncate">{auth.user.email}</span>
      <Button size="sm" variant="ghost" onClick={auth.signOut} className="text-white/70"><LogOut className="h-4 w-4" /></Button>
    </div>
  );
}

function ProfileCard({ profile, onRename, guest }: { profile: Profile; onRename: (n: string) => void; guest: boolean }) {
  const [edit, setEdit] = useState(false); const [name, setName] = useState(profile.callsign);
  const kd = profile.deaths ? (profile.frags / profile.deaths).toFixed(2) : profile.frags.toFixed(2);
  return (
    <div className="panel min-w-0 max-w-full p-4 text-white">
      <div className="flex items-center gap-2">
        {edit ? (
          <form className="flex gap-2" onSubmit={e => { e.preventDefault(); if (name.trim().length >= 2) { onRename(name.trim()); setEdit(false); } }}>
            <Input value={name} onChange={e => setName(e.target.value)} maxLength={20} className="h-8 w-40 bg-black/50" autoFocus />
            <Button size="sm" type="submit"><Check className="h-4 w-4" /></Button>
          </form>
        ) : (
          <><span className="font-display text-2xl uppercase">{profile.callsign}</span><button aria-label="Rename" onClick={() => setEdit(true)} className="text-white/50 hover:text-white"><Pencil className="h-3.5 w-3.5" /></button></>
        )}
        {guest && <span className="rounded bg-white/10 px-2 py-0.5 text-xs text-white/60">Guest · saved on this device</span>}
      </div>
      <div className="mt-3 grid grid-cols-3 gap-x-6 gap-y-2 text-sm sm:grid-cols-5">
        <Stat label="Credits" value={profile.credits.toLocaleString()} accent />
        <Stat label="Wins" value={`${profile.wins}/${profile.matches}`} />
        <Stat label="Frags" value={profile.frags.toLocaleString()} />
        <Stat label="K/D" value={kd} />
        <Stat label="Best streak" value={String(profile.bestStreak)} icon />
      </div>
    </div>
  );
}
const Stat = ({ label, value, accent, icon }: { label: string; value: string; accent?: boolean; icon?: boolean }) => (
  <div><div className="text-[11px] uppercase tracking-wider text-white/45">{label}</div><div className={`flex items-center gap-1 font-display text-xl ${accent ? 'text-primary' : ''}`}>{icon && <Trophy className="h-4 w-4 text-yellow-400" />}{value}</div></div>
);
