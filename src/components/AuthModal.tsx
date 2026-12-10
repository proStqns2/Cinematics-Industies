import React, { useState } from 'react';
import { motion } from 'framer-motion';
import {
  X,
  Mail,
  Lock,
  User,
  Briefcase,
  LogOut,
  CheckCircle2,
  Loader2,
  ShieldCheck,
  Sparkles,
  Cloud,
  Users,
  Cpu,
  Boxes,
} from 'lucide-react';
import {
  signInAccount,
  signOutAccount,
  signUpAccount,
  updateUserProfile,
  type UserProfile,
} from '../engine/supabaseWorkspace';

const AVATAR_SWATCHES = ['#00F5D4', '#F59E0B', '#10B981', '#F43F5E', '#A78BFA', '#38BDF8'];

interface AuthModalProps {
  open: boolean;
  userId: string | null;
  userEmail: string | null;
  profile: UserProfile | null;
  onClose: () => void;
  onProfileUpdated: (p: UserProfile) => void;
  onNotify: (msg: string) => void;
}

export const AuthModal: React.FC<AuthModalProps> = ({
  open,
  userId,
  userEmail,
  profile,
  onClose,
  onProfileUpdated,
  onNotify,
}) => {
  const [mode, setMode] = useState<'signup' | 'signin'>('signup');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState(profile?.display_name ?? '');
  const [title, setTitle] = useState(profile?.title ?? 'Ingénieur Mécanique');
  const [avatarColor, setAvatarColor] = useState(profile?.avatar_color ?? '#00F5D4');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);

  if (!open) return null;

  const handleAuthSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    if (!email.trim() || password.length < 6) {
      setError('Email valide et mot de passe (6+ caractères) requis.');
      return;
    }
    setBusy(true);
    try {
      if (mode === 'signup') {
        const res = await signUpAccount(email, password, displayName, title);
        if (res.needsConfirmation) {
          setInfo('Compte créé ! Vérifiez votre boîte mail pour confirmer votre adresse.');
        } else {
          onNotify('Compte Supabase créé & connecté ! Votre workspace personnel est prêt.');
          onClose();
        }
      } else {
        await signInAccount(email, password);
        onNotify('Connexion Supabase réussie !');
        onClose();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur d’authentification.');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!userId) return;
    setBusy(true);
    setError(null);
    try {
      const updated = await updateUserProfile(userId, {
        display_name: (displayName || profile?.display_name || 'Ingénieur').trim(),
        title: (title || profile?.title || 'Ingénieur Mécanique').trim(),
        avatar_color: avatarColor,
      });
      onProfileUpdated(updated);
      onNotify('Profil ingénieur mis à jour.');
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur mise à jour profil.');
    } finally {
      setBusy(false);
    }
  };

  const handleSignOut = async () => {
    setBusy(true);
    try {
      await signOutAccount();
      onNotify('Déconnecté.');
      onClose();
    } finally {
      setBusy(false);
    }
  };

  return (
    <motion.div
      initial={{ opacity: 0 }}
      animate={{ opacity: 1 }}
      exit={{ opacity: 0 }}
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-lg"
      onClick={() => !busy && onClose()}
    >
      <motion.div
        initial={{ opacity: 0, y: 18, scale: 0.96 }}
        animate={{ opacity: 1, y: 0, scale: 1 }}
        transition={{ type: 'spring', stiffness: 360, damping: 30 }}
        className={`relative w-full overflow-hidden rounded-3xl border border-slate-700/80 bg-[#060c18] shadow-[0_32px_90px_-20px_rgba(0,0,0,0.92)] ${
          userId ? 'max-w-md' : 'max-w-3xl'
        }`}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top metallic beam */}
        <div className="h-1 w-full bg-gradient-to-r from-[#00F5D4] via-amber-400 to-emerald-400" />

        <div className={userId ? '' : 'grid grid-cols-1 md:grid-cols-12'}>
          {/* Left visual identity panel (Sign In / Sign Up) */}
          {!userId && (
            <div className="relative hidden overflow-hidden border-r border-slate-800/80 md:col-span-5 md:flex md:flex-col md:justify-between">
              <img
                src={mode === 'signup' ? '/hero-bg.jpg' : '/doom-spark-bg.jpg'}
                alt="SI-Studio Engineering Visual"
                className="absolute inset-0 h-full w-full object-cover object-center transition-all duration-700"
              />
              <div
                className="absolute inset-0"
                style={{
                  background:
                    mode === 'signup'
                      ? 'linear-gradient(180deg, rgba(4,9,18,0.52) 0%, rgba(5,12,24,0.34) 45%, rgba(4,9,18,0.94) 100%)'
                      : 'linear-gradient(180deg, rgba(3,12,8,0.48) 0%, rgba(4,16,11,0.32) 45%, rgba(3,10,7,0.95) 100%)',
                }}
              />
              <div className="relative z-10 p-6">
                <div className="inline-flex items-center gap-2 rounded-2xl border border-white/20 bg-black/45 px-3 py-1.5 backdrop-blur-md">
                  <img src="/brand-logo.png" alt="SI-Studio" className="h-5 w-5 object-contain" />
                  <span className="font-display text-xs font-black tracking-wider text-white">
                    SI-<span className={mode === 'signup' ? 'text-[#00F5D4]' : 'text-emerald-300'}>Studio</span>
                  </span>
                </div>
              </div>
              <div className="relative z-10 space-y-3 p-6">
                <span className="inline-block rounded-full border border-amber-300/45 bg-amber-400/15 px-2.5 py-0.5 font-mono text-[9px] font-bold uppercase tracking-widest text-amber-200 backdrop-blur-sm">
                  {mode === 'signup' ? 'Nouveau Profil Ingénieur' : 'Sanctum Cloud RLS'}
                </span>
                <h3 className="font-display text-xl font-black leading-tight text-white drop-shadow">
                  {mode === 'signup'
                    ? 'Concevez, simulez & collaborez en direct.'
                    : 'Retrouvez vos schémas & rooms Multi-Work.'}
                </h3>
                <ul className="space-y-1.5 text-[11px] text-slate-200/95">
                  <li className="flex items-center gap-2">
                    <Cpu className="h-3.5 w-3.5 shrink-0 text-[#00F5D4]" />
                    20 liaisons ISO 3952 &amp; solveur cinématique 2D/3D
                  </li>
                  <li className="flex items-center gap-2">
                    <Boxes className="h-3.5 w-3.5 shrink-0 text-emerald-300" />
                    7 diagrammes SysML + SI-SPARK Multimodal
                  </li>
                  <li className="flex items-center gap-2">
                    <Users className="h-3.5 w-3.5 shrink-0 text-amber-300" />
                    Multi-Work Duo temps réel (Yjs + Supabase)
                  </li>
                </ul>
                <p className="pt-1 font-mono text-[9px] text-slate-300/80">
                  Développement de RYAD YAZIDI · Cinematics Industries
                </p>
              </div>
            </div>
          )}

          <div className={userId ? 'p-6' : 'p-6 sm:p-7 md:col-span-7'}>
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="flex h-11 w-11 items-center justify-center rounded-2xl border border-cyan-400/35 bg-slate-950 p-1.5 shadow-[0_0_20px_-6px_rgba(0,245,212,0.45)]">
                <img src="/brand-logo.png" alt="Logo" className="h-full w-full object-contain" />
              </div>
              <div>
                <div className="flex items-center gap-1.5 font-mono text-[10px] font-bold uppercase tracking-wider text-emerald-400">
                  <Cloud className="h-3 w-3" />
                  Supabase Cloud · RLS Sécurisé
                </div>
                <h2 className="font-display text-lg font-bold text-white">
                  {userId ? 'Mon Profil Ingénieur' : mode === 'signup' ? 'Créer un compte ingénieur' : 'Connexion sécurisée'}
                </h2>
              </div>
            </div>
            <button
              type="button"
              onClick={() => !busy && onClose()}
              className="rounded-xl p-1.5 text-slate-400 transition hover:bg-slate-800 hover:text-white cursor-pointer"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {userId ? (
            /* CONNECTED PROFILE VIEW */
            <form onSubmit={handleSaveProfile} className="mt-5 space-y-4">
              <div className="flex items-center gap-3 rounded-2xl border border-emerald-500/25 bg-emerald-950/20 p-3">
                <div
                  className="flex h-11 w-11 shrink-0 items-center justify-center rounded-full font-display text-base font-bold text-slate-950"
                  style={{ backgroundColor: avatarColor || profile?.avatar_color || '#00F5D4' }}
                >
                  {(displayName || profile?.display_name || userEmail || 'I').slice(0, 1).toUpperCase()}
                </div>
                <div className="min-w-0">
                  <div className="truncate text-sm font-bold text-white">
                    {profile?.display_name || 'Ingénieur'}
                  </div>
                  <div className="truncate font-mono text-[11px] text-slate-400">{userEmail}</div>
                </div>
                <CheckCircle2 className="ml-auto h-4 w-4 shrink-0 text-emerald-400" />
              </div>

              <label className="block space-y-1 text-xs">
                <span className="text-slate-400">Nom affiché (Multi-Work & commentaires)</span>
                <input
                  value={displayName || profile?.display_name || ''}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-cyan-400"
                />
              </label>

              <label className="block space-y-1 text-xs">
                <span className="text-slate-400">Spécialité / Rôle</span>
                <input
                  value={title || profile?.title || ''}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full rounded-xl border border-slate-700 bg-slate-950 px-3 py-2 text-sm text-white outline-none focus:border-cyan-400"
                />
              </label>

              <div className="space-y-1.5 text-xs">
                <span className="text-slate-400">Couleur de présence temps réel</span>
                <div className="flex gap-2">
                  {AVATAR_SWATCHES.map((col) => (
                    <button
                      key={col}
                      type="button"
                      onClick={() => setAvatarColor(col)}
                      className={`h-7 w-7 rounded-full transition ${
                        avatarColor === col ? 'scale-110 ring-2 ring-white ring-offset-2 ring-offset-slate-950' : 'opacity-75 hover:opacity-100'
                      }`}
                      style={{ backgroundColor: col }}
                    />
                  ))}
                </div>
              </div>

              {error && (
                <div className="rounded-xl border border-rose-500/40 bg-rose-950/40 px-3 py-2 text-xs text-rose-200">
                  {error}
                </div>
              )}

              <div className="flex items-center justify-between gap-2 pt-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={handleSignOut}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-rose-500/35 bg-rose-500/10 px-3 py-2 text-xs font-semibold text-rose-300 hover:bg-rose-500/20"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  Déconnexion
                </button>
                <button
                  type="submit"
                  disabled={busy}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-[#00F5D4] px-4 py-2 text-xs font-bold text-slate-950 hover:bg-cyan-300 disabled:opacity-50"
                >
                  {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                  Enregistrer
                </button>
              </div>
            </form>
          ) : (
            /* SIGN UP / SIGN IN VIEW */
            <div className="mt-5 space-y-4">
              <div className="grid grid-cols-2 gap-1 rounded-xl border border-slate-800 bg-slate-950 p-1 text-xs font-semibold">
                <button
                  type="button"
                  onClick={() => { setMode('signup'); setError(null); setInfo(null); }}
                  className={`rounded-lg py-2 transition ${
                    mode === 'signup' ? 'bg-[#00F5D4]/20 text-[#00F5D4]' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Inscription gratuite
                </button>
                <button
                  type="button"
                  onClick={() => { setMode('signin'); setError(null); setInfo(null); }}
                  className={`rounded-lg py-2 transition ${
                    mode === 'signin' ? 'bg-[#00F5D4]/20 text-[#00F5D4]' : 'text-slate-400 hover:text-white'
                  }`}
                >
                  Se connecter
                </button>
              </div>

              <form onSubmit={handleAuthSubmit} className="space-y-3">
                {mode === 'signup' && (
                  <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-2">
                    <label className="space-y-1 text-xs">
                      <span className="text-slate-400">Nom / Pseudo</span>
                      <div className="relative">
                        <User className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-500" />
                        <input
                          value={displayName}
                          onChange={(e) => setDisplayName(e.target.value)}
                          placeholder="Ryad Yazidi"
                          className="w-full rounded-xl border border-slate-700 bg-slate-950 py-2 pl-8 pr-2.5 text-xs text-white outline-none focus:border-cyan-400"
                        />
                      </div>
                    </label>
                    <label className="space-y-1 text-xs">
                      <span className="text-slate-400">Rôle</span>
                      <div className="relative">
                        <Briefcase className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-500" />
                        <input
                          value={title}
                          onChange={(e) => setTitle(e.target.value)}
                          placeholder="CPGE / Ingénieur"
                          className="w-full rounded-xl border border-slate-700 bg-slate-950 py-2 pl-8 pr-2.5 text-xs text-white outline-none focus:border-cyan-400"
                        />
                      </div>
                    </label>
                  </div>
                )}

                <label className="block space-y-1 text-xs">
                  <span className="text-slate-400">Adresse email</span>
                  <div className="relative">
                    <Mail className="absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="ingenieur@cinematics.io"
                      className="w-full rounded-xl border border-slate-700 bg-slate-950 py-2 pl-9 pr-3 text-sm text-white outline-none focus:border-cyan-400"
                    />
                  </div>
                </label>

                <label className="block space-y-1 text-xs">
                  <span className="text-slate-400">Mot de passe (min. 6 caractères)</span>
                  <div className="relative">
                    <Lock className="absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
                    <input
                      type="password"
                      required
                      minLength={6}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      placeholder="••••••••"
                      className="w-full rounded-xl border border-slate-700 bg-slate-950 py-2 pl-9 pr-3 text-sm text-white outline-none focus:border-cyan-400"
                    />
                  </div>
                </label>

                {error && (
                  <div className="rounded-xl border border-rose-500/40 bg-rose-950/40 px-3 py-2 text-xs text-rose-200">
                    {error}
                  </div>
                )}
                {info && (
                  <div className="rounded-xl border border-emerald-500/40 bg-emerald-950/40 px-3 py-2 text-xs text-emerald-200">
                    {info}
                  </div>
                )}

                <button
                  type="submit"
                  disabled={busy}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-[#00F5D4] to-cyan-400 py-2.5 text-sm font-bold text-slate-950 shadow-lg shadow-cyan-500/20 transition hover:brightness-110 disabled:opacity-50"
                >
                  {busy ? (
                    <Loader2 className="h-4 w-4 animate-spin" />
                  ) : (
                    <Sparkles className="h-4 w-4" />
                  )}
                  {mode === 'signup' ? 'Créer mon compte & Workspace' : 'Accéder à mes Workspaces'}
                </button>
              </form>

              <div className="flex items-start gap-2 rounded-xl border border-slate-800 bg-slate-950/70 p-2.5 text-[11px] text-slate-400">
                <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
                <span>
                  À l’inscription, un espace personnel <strong>Multi-Work</strong> est créé automatiquement avec code d’invitation équipe, historique de versions et synchronisation temps réel.
                </span>
              </div>
            </div>
          )}
          </div>
        </div>
      </motion.div>
    </motion.div>
  );
};
