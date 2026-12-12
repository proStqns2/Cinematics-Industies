import React from 'react';
import {
  Activity, Bot, Check, ChevronRight, Cloud, KeyRound, Moon, Palette,
  Settings2, ShieldCheck, Sparkles, Sun, Terminal, User,
} from 'lucide-react';
import type { GeminiConfig } from '../../types/mecha';
import type { BackendHealthSnapshot } from '../TopNavHeader';

interface SiteSettingsPageProps {
  isSparkTheme: boolean;
  geminiConfig: GeminiConfig;
  backendHealth: BackendHealthSnapshot;
  userEmail: string | null;
  displayName: string | null;
  copilotOpen: boolean;
  consoleOpen: boolean;
  onToggleTheme: () => void;
  onOpenApiSettings: () => void;
  onOpenAccount: () => void;
  onToggleCopilot: () => void;
  onToggleConsole: () => void;
  onOpenLiveCommandDeck: () => void;
  onOpenCommandPalette: () => void;
  onOpenAudit: () => void;
}

const SettingCard: React.FC<{ title: string; description: string; icon: React.ReactNode; children: React.ReactNode }> = ({ title, description, icon, children }) => (
  <section className="rounded-2xl border border-slate-700/70 bg-[#0a111b]/90 p-4 shadow-[0_18px_50px_-34px_rgba(0,0,0,.85)] sm:p-5">
    <div className="mb-4 flex items-start gap-3">
      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-cyan-400/20 bg-cyan-400/[.07] text-cyan-200">{icon}</span>
      <div className="min-w-0"><h2 className="text-sm font-semibold text-slate-100">{title}</h2><p className="mt-1 text-xs leading-relaxed text-slate-400">{description}</p></div>
    </div>
    {children}
  </section>
);

const ActionRow: React.FC<{ title: string; detail: string; icon: React.ReactNode; onClick: () => void; trailing?: React.ReactNode }> = ({ title, detail, icon, onClick, trailing }) => (
  <button type="button" onClick={onClick} className="group flex w-full items-center gap-3 rounded-xl border border-white/[.06] bg-black/20 px-3 py-3 text-left transition hover:border-cyan-300/30 hover:bg-cyan-300/[.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-cyan-300/70">
    <span className="text-slate-400 transition group-hover:text-cyan-200">{icon}</span>
    <span className="min-w-0 flex-1"><span className="block text-xs font-semibold text-slate-200">{title}</span><span className="mt-0.5 block truncate text-[10px] text-slate-500">{detail}</span></span>
    {trailing ?? <ChevronRight className="h-4 w-4 text-slate-600 transition group-hover:translate-x-0.5 group-hover:text-cyan-200" />}
  </button>
);

export const SiteSettingsPage: React.FC<SiteSettingsPageProps> = ({
  isSparkTheme, geminiConfig, backendHealth, userEmail, displayName, copilotOpen, consoleOpen,
  onToggleTheme, onOpenApiSettings, onOpenAccount, onToggleCopilot, onToggleConsole, onOpenLiveCommandDeck, onOpenCommandPalette, onOpenAudit,
}) => {
  const hasApiKey = geminiConfig.apiKey.trim().length > 0;
  const connectionLabel = backendHealth.status === 'online' ? 'API connectée' : backendHealth.status === 'checking' ? 'Vérification en cours' : 'Mode local actif';
  return (
    <main className="h-full min-h-0 overflow-y-auto bg-[radial-gradient(ellipse_at_50%_-15%,rgba(0,210,220,.09),transparent_52%),#050810] px-4 py-8 text-slate-100 sm:px-8 lg:px-12">
      <div className="mx-auto max-w-5xl">
        <header className="mb-7 flex flex-wrap items-end justify-between gap-4 border-b border-white/[.08] pb-5">
          <div><div className="mb-2 inline-flex items-center gap-2 font-mono text-[10px] uppercase tracking-[.22em] text-cyan-200"><Settings2 size={14} /> SI-STUDIO · PRÉFÉRENCES</div><h1 className="text-3xl font-semibold tracking-tight text-white sm:text-4xl">Paramètres du site</h1><p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-400">Thème, configuration IA, compte cloud et outils — réunis ici, sans encombrer la barre de navigation.</p></div>
          <div className="rounded-xl border border-white/[.08] bg-black/25 px-3 py-2 font-mono text-[10px] text-slate-400"><span className={`mr-2 inline-block h-2 w-2 rounded-full ${backendHealth.status === 'online' ? 'bg-emerald-400' : backendHealth.status === 'checking' ? 'animate-pulse bg-amber-300' : 'bg-slate-500'}`} />{connectionLabel}{backendHealth.latencyMs != null && backendHealth.status === 'online' ? ` · ${backendHealth.latencyMs} ms` : ''}</div>
        </header>

        <div className="grid gap-4 md:grid-cols-2">
          <SettingCard title="Apparence" description="Choisis l’identité visuelle globale. La préférence est conservée par SI-STUDIO." icon={<Palette size={17} />}>
            <div className="grid grid-cols-2 gap-2">
              <button type="button" aria-pressed={!isSparkTheme} onClick={() => { if (isSparkTheme) onToggleTheme(); }} className={`flex min-h-12 items-center justify-center gap-2 rounded-xl border px-3 text-xs font-semibold transition ${!isSparkTheme ? 'border-cyan-300/45 bg-cyan-300/10 text-cyan-100' : 'border-white/[.08] bg-black/20 text-slate-400 hover:text-white'}`}><Moon size={15} /> SI-STUDIO</button>
              <button type="button" aria-pressed={isSparkTheme} onClick={() => { if (!isSparkTheme) onToggleTheme(); }} className={`flex min-h-12 items-center justify-center gap-2 rounded-xl border px-3 text-xs font-semibold transition ${isSparkTheme ? 'border-emerald-300/45 bg-emerald-300/10 text-emerald-100' : 'border-white/[.08] bg-black/20 text-slate-400 hover:text-white'}`}><Sparkles size={15} /> SI-Spark</button>
            </div>
            <p className="mt-3 flex items-center gap-2 text-[10px] leading-relaxed text-slate-500"><Sun size={13} /> Les animations respectent aussi le réglage « réduire les animations » de ton système.</p>
          </SettingCard>

          <SettingCard title="IA & accès API" description="Gère le fournisseur Gemini et les paramètres réellement utilisés par les ateliers IA." icon={<KeyRound size={17} />}>
            <ActionRow title={hasApiKey ? `Gemini configuré · ${geminiConfig.model}` : 'Configurer Gemini'} detail={hasApiKey ? `${geminiConfig.surface} · mode ${geminiConfig.mode}` : 'Aucune clé enregistrée dans cette session'} icon={<KeyRound size={16} />} onClick={onOpenApiSettings} trailing={<span className={`rounded-full px-2 py-1 font-mono text-[9px] ${hasApiKey ? 'bg-emerald-400/10 text-emerald-300' : 'bg-amber-400/10 text-amber-200'}`}>{hasApiKey ? 'ACTIF' : 'CONFIGURER'}</span>} />
            <div className="mt-3 flex items-start gap-2 rounded-lg border border-white/[.05] bg-black/15 px-3 py-2 text-[10px] leading-relaxed text-slate-500"><ShieldCheck size={13} className="mt-0.5 shrink-0 text-emerald-300/70" />La clé se gère dans le panneau sécurisé existant; elle n’est jamais affichée dans cette page.</div>
          </SettingCard>

          <SettingCard title="Compte & espace cloud" description="État de session et accès au profil SI-STUDIO / Supabase." icon={<Cloud size={17} />}>
            <ActionRow title={displayName || 'Connexion / création de compte'} detail={userEmail || 'Connecte-toi pour synchroniser les espaces cloud'} icon={<User size={16} />} onClick={onOpenAccount} trailing={<span className={`rounded-full px-2 py-1 font-mono text-[9px] ${userEmail ? 'bg-emerald-400/10 text-emerald-300' : 'bg-slate-700/50 text-slate-400'}`}>{userEmail ? 'CONNECTÉ' : 'LOCAL'}</span>} />
            <div className="mt-3 flex items-center gap-2 text-[10px] text-slate-500"><Check size={13} className="text-emerald-300" />Les modifications locales et les ateliers restent accessibles sans connexion cloud.</div>
          </SettingCard>

          <SettingCard title="Outils & raccourcis" description="Accès rapide aux outils transversaux; leur état reflète les panneaux actifs." icon={<Activity size={17} />}>
            <div className="space-y-2">
              <ActionRow title={copilotOpen ? 'Fermer le copilote' : 'Ouvrir le copilote IA'} detail="Assistant et audit qualité du projet courant" icon={<Bot size={16} />} onClick={onToggleCopilot} trailing={<span className="font-mono text-[9px] text-slate-500">{copilotOpen ? 'OUVERT' : 'FERMÉ'}</span>} />
              <ActionRow title={consoleOpen ? 'Fermer la console' : 'Ouvrir la console / Muse CLI'} detail="Journaux et commandes de l’espace courant" icon={<Terminal size={16} />} onClick={onToggleConsole} trailing={<span className="font-mono text-[9px] text-slate-500">{consoleOpen ? 'OUVERTE' : 'FERMÉE'}</span>} />
              <ActionRow title="Ouvrir SI-Spark Live & Workers" detail="Panneau des canaux temps réel, workers et commandes Live" icon={<Activity size={16} />} onClick={onOpenLiveCommandDeck} />
              <ActionRow title="Ouvrir la palette de commandes" detail="Navigation et actions clavier · Ctrl/Cmd + K" icon={<Settings2 size={16} />} onClick={onOpenCommandPalette} />
              <ActionRow title="Audit du projet actif" detail="Qualité et diagnostics de l’atelier courant" icon={<Activity size={16} />} onClick={onOpenAudit} />
            </div>
          </SettingCard>
        </div>
        <footer className="mt-6 border-t border-white/[.06] pt-4 font-mono text-[9px] text-slate-600">SI-STUDIO · Paramètres enregistrés selon les services déjà connectés · préférences de thème locales</footer>
      </div>
    </main>
  );
};
