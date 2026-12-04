import React, { useState } from 'react';
import { Lock, LogIn, ShieldCheck, UserCheck } from 'lucide-react';
import {
  auth,
  createUserWithEmailAndPassword,
  googleProvider,
  signInWithEmailAndPassword,
  signInWithPopup,
} from '../firebase';

interface InvestigatorAuthGateProps {
  targetPortalLabel: string;
  onSwitchToCustomer: () => void;
}

export const InvestigatorAuthGate: React.FC<InvestigatorAuthGateProps> = ({
  targetPortalLabel,
  onSwitchToCustomer,
}) => {
  const [mode, setMode] = useState<'signin' | 'register'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleGoogleSignIn = async () => {
    setError(null);
    setLoading(true);
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Google sign-in failed');
    } finally {
      setLoading(false);
    }
  };

  const handleEmailAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email.trim() || !password) {
      setError('Enter your officer email and password.');
      return;
    }
    setError(null);
    setLoading(true);
    try {
      if (mode === 'signin') {
        await signInWithEmailAndPassword(auth, email.trim(), password);
      } else {
        await createUserWithEmailAndPassword(auth, email.trim(), password);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Authentication failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="mx-auto max-w-lg rounded-2xl border border-[#E7E3DA] bg-white p-6 shadow-sm">
      <div className="flex items-center gap-3 border-b border-[#EFECE4] pb-4">
        <div className="flex h-10 w-10 items-center justify-center rounded-full bg-[#1D3754] text-[#D6B26B]">
          <Lock className="h-5 w-5" />
        </div>
        <div>
          <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
            Firebase Investigator Auth · vyuham-auth
          </div>
          <h2 className="font-serif text-xl font-semibold text-[#1A2433]">
            Sign in for {targetPortalLabel}
          </h2>
        </div>
      </div>

      <p className="mt-3 text-xs leading-relaxed text-slate-600">
        Investigator Forensics and Bank &amp; Police Escalation workspaces require authenticated
        officer access under RBI/2026-27/311–316 data protection controls. Customers can check their
        held vs. free balance without signing in.
      </p>

      {error && (
        <div
          role="alert"
          className="mt-3 rounded-xl border border-rose-200 bg-rose-50 px-3.5 py-2 text-xs text-rose-800"
        >
          {error}
        </div>
      )}

      <div className="mt-4 space-y-3">
        <button
          type="button"
          disabled={loading}
          onClick={handleGoogleSignIn}
          className="flex w-full items-center justify-center gap-2 rounded-xl border border-[#D4DCE8] bg-[#F7F9FC] px-4 py-2.5 text-xs font-semibold text-[#1D3754] transition hover:bg-[#EEF2F7] disabled:opacity-60"
        >
          <ShieldCheck className="h-4 w-4 text-[#1D3754]" />
          <span>Sign in with Google (Officer SSO)</span>
        </button>

        <div className="relative flex items-center py-1">
          <div className="flex-grow border-t border-[#EFECE4]" />
          <span className="mx-3 text-[10px] font-medium uppercase tracking-wider text-slate-400">
            or officer credentials
          </span>
          <div className="flex-grow border-t border-[#EFECE4]" />
        </div>

        <form onSubmit={handleEmailAuth} className="space-y-3">
          <div>
            <label htmlFor="officer-email" className="block text-[11px] font-medium text-slate-600">
              Officer Email
            </label>
            <input
              id="officer-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="officer@vyuham-bank.in"
              className="mt-1 w-full rounded-xl border border-[#E7E3DA] bg-[#FAF9F6] px-3 py-2 text-xs text-[#1A2433] focus:border-[#1D3754] focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="officer-password" className="block text-[11px] font-medium text-slate-600">
              Password
            </label>
            <input
              id="officer-password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="mt-1 w-full rounded-xl border border-[#E7E3DA] bg-[#FAF9F6] px-3 py-2 text-xs text-[#1A2433] focus:border-[#1D3754] focus:outline-none"
            />
          </div>

          <button
            type="submit"
            disabled={loading}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-[#1D3754] px-4 py-2.5 text-xs font-semibold text-white transition hover:bg-[#162C44] disabled:opacity-60"
          >
            <LogIn className="h-3.5 w-3.5" />
            <span>
              {loading
                ? 'Authenticating…'
                : mode === 'signin'
                  ? 'Sign in to Officer Workspace'
                  : 'Create Officer Account'}
            </span>
          </button>
        </form>

        <div className="flex items-center justify-between pt-1 text-[11px] text-slate-500">
          <button
            type="button"
            onClick={() => {
              setMode((m) => (m === 'signin' ? 'register' : 'signin'));
              setError(null);
            }}
            className="font-medium text-[#1D3754] hover:underline"
          >
            {mode === 'signin' ? 'Register new officer credentials' : 'Back to officer sign in'}
          </button>

          <button
            type="button"
            onClick={onSwitchToCustomer}
            className="inline-flex items-center gap-1 font-medium text-emerald-800 hover:underline"
          >
            <UserCheck className="h-3.5 w-3.5" />
            Customer Account Lookup
          </button>
        </div>
      </div>
    </div>
  );
};
