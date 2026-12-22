import { useEffect, useState } from 'react';
import { loginWithRedirect, logout } from 'zitejs/auth';
import { audio } from '../game/audio';
import { loadSettings, saveSettings, type Settings } from '../game/settings';
import { useProfile } from './useProfile';
import { MainMenu } from './MainMenu';
import { MatchSetup } from './MatchSetup';
import { Armory } from './Armory';
import { OptionsPanel } from './OptionsPanel';
import { Play } from './Play';

type Phase = 'menu' | 'setup' | 'armory' | 'options' | 'play';

export function Game({ user }: { user: { firstName?: string | null; email: string } | null }) {
  const [phase, setPhase] = useState<Phase>('menu');
  const [settings, setSettingsState] = useState<Settings>(loadSettings);
  const [matchKey, setMatchKey] = useState(0);
  const prof = useProfile(!!user);
  const setSettings = (s: Settings) => { setSettingsState(s); saveSettings(s); };
  useEffect(() => {
    const start = () => { void audio.resume().then(() => { if (phase !== 'play') audio.setMusic('menu'); }); };
    window.addEventListener('pointerdown', start, { once: true });
    return () => window.removeEventListener('pointerdown', start);
  }, [phase]);
  useEffect(() => { if (phase !== 'play' && audio.ctx) audio.setMusic('menu'); }, [phase]);

  const auth = { user, signIn: () => loginWithRedirect(), signOut: () => logout() };
  if (phase === 'play' && prof.profile)
    return <Play key={matchKey} settings={settings} profile={prof.profile} record={prof.record} onQuit={() => setPhase('menu')} onRematch={() => setMatchKey(k => k + 1)} />;
  return (
    <div className="relative min-h-screen overflow-hidden bg-background">
      {phase === 'menu' && <MainMenu auth={auth} profile={prof.profile} loading={prof.loading} onRename={name => prof.act.mutate({ kind: 'rename', name })} go={p => setPhase(p)} />}
      {phase === 'setup' && <MatchSetup settings={settings} setSettings={setSettings} profile={prof.profile} onBack={() => setPhase('menu')} onEquip={w => prof.act.mutate({ kind: 'equip', weapon: w })} onStart={() => { setMatchKey(k => k + 1); setPhase('play'); }} />}
      {phase === 'armory' && <Armory profile={prof.profile} act={prof.act} signedIn={!!user} onBack={() => setPhase('menu')} />}
      {phase === 'options' && <OptionsPanel settings={settings} setSettings={setSettings} onBack={() => setPhase('menu')} />}
    </div>
  );
}
