import React, { useState } from 'react';
import { ArrowLeft, Car, Loader2, PlaneLanding, ShieldCheck } from 'lucide-react';
import { BrandLogo } from './BrandLogo.tsx';
import { useAuth } from '../context/AuthContext.tsx';

interface AuthGatePageProps {
  initialIntent: 'passenger' | 'driver';
  onBack: () => void;
  onSuccess: (intent: 'passenger' | 'driver') => void;
}

export function AuthGatePage({ initialIntent, onBack, onSuccess }: AuthGatePageProps) {
  const { signInWithGoogle, authError } = useAuth();
  const [intent, setIntent] = useState<'passenger' | 'driver'>(initialIntent);
  const [busy, setBusy] = useState(false);

  const handleSignIn = async () => {
    setBusy(true);
    const ok = await signInWithGoogle();
    setBusy(false);
    if (ok) {
      onSuccess(intent);
    }
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col">
      <header className="bg-white border-b border-slate-200 px-6 h-16 flex items-center justify-between">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-navy-900 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Back to FLYPOOL</span>
        </button>
        <BrandLogo size="sm" />
      </header>

      <main className="flex-1 flex items-center justify-center p-6">
        <div className="w-full max-w-4xl bg-white border border-slate-200 rounded-xl overflow-hidden grid grid-cols-1 lg:grid-cols-12">
          <div className="lg:col-span-5 bg-navy-950 text-white p-8 flex flex-col justify-between">
            <div className="space-y-4">
              <BrandLogo inverted />
              <h1 className="text-2xl font-bold leading-snug pt-2">
                Land Together. Ride Together. Pay Less.
              </h1>
              <p className="text-sm text-slate-300 leading-relaxed">
                Sign in with your Google account to match with co-passengers arriving at Mumbai, Delhi, Bengaluru, or Hyderabad airports—or onboard your vehicle as a verified driver partner.
              </p>
            </div>

            <div className="space-y-3 pt-8 border-t border-white/10 text-xs text-slate-300">
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
                <span>Verified authentication via Firebase ID tokens with role-based PostgreSQL access.</span>
              </div>
              <div className="flex items-start gap-2.5">
                <ShieldCheck className="w-4 h-4 text-sky-400 shrink-0 mt-0.5" />
                <span>Your phone number and documents remain hidden from other passengers.</span>
              </div>
            </div>
          </div>

          <div className="lg:col-span-7 p-8 lg:p-10 flex flex-col justify-center space-y-6">
            <div>
              <h2 className="text-2xl font-bold text-navy-900">Sign in or Create Account</h2>
              <p className="text-sm text-slate-600 mt-1">
                Choose how you want to start on FLYPOOL. You can manage roles and verification in settings anytime.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <button
                type="button"
                onClick={() => setIntent('passenger')}
                className={`p-4 rounded-xl border text-left transition-colors cursor-pointer ${
                  intent === 'passenger'
                    ? 'border-sky-600 bg-sky-50/60'
                    : 'border-slate-200 hover:border-slate-400 bg-white'
                }`}
              >
                <PlaneLanding className="w-5 h-5 text-sky-600" />
                <p className="text-sm font-bold text-navy-900 mt-2.5">Passenger</p>
                <p className="text-xs text-slate-600 mt-1">
                  Enter your flight, match corridors, split airport cab fares up to 65%.
                </p>
              </button>

              <button
                type="button"
                onClick={() => setIntent('driver')}
                className={`p-4 rounded-xl border text-left transition-colors cursor-pointer ${
                  intent === 'driver'
                    ? 'border-sky-600 bg-sky-50/60'
                    : 'border-slate-200 hover:border-slate-400 bg-white'
                }`}
              >
                <Car className="w-5 h-5 text-sky-600" />
                <p className="text-sm font-bold text-navy-900 mt-2.5">Driver Partner</p>
                <p className="text-xs text-slate-600 mt-1">
                  Register your sedan/SUV, accept pooled airport rides, earn full corridor fares.
                </p>
              </button>
            </div>

            {authError && (
              <div className="p-3 rounded-lg bg-red-50 border border-red-200 text-xs text-red-700">
                {authError}
              </div>
            )}

            <button
              type="button"
              onClick={() => void handleSignIn()}
              disabled={busy}
              className="w-full py-3 px-4 rounded-lg bg-navy-900 hover:bg-navy-800 disabled:opacity-60 text-white text-sm font-semibold flex items-center justify-center gap-3 transition-colors cursor-pointer"
            >
              {busy ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Signing in with Google...</span>
                </>
              ) : (
                <>
                  <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#EA4335"
                      d="M12 5c1.6 0 3 .6 4.1 1.6l3.1-3.1C17.3 1.7 14.8 1 12 1 7.4 1 3.5 3.6 1.6 7.4l3.7 2.8C6.2 7.2 8.9 5 12 5z"
                    />
                    <path
                      fill="#4285F4"
                      d="M23.5 12.3c0-.8-.1-1.6-.2-2.3H12v4.5h6.5c-.3 1.5-1.1 2.8-2.4 3.6l3.7 2.9c2.2-2 3.7-5 3.7-8.7z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.3 14.8c-.2-.7-.4-1.5-.4-2.3s.1-1.6.4-2.3L1.6 7.4C.6 9.4 0 11.6 0 12.5s.6 3.1 1.6 5.1l3.7-2.8z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 24c3.2 0 6-1.1 8-3l-3.7-2.9c-1.1.7-2.5 1.2-4.3 1.2-3.1 0-5.8-2.1-6.7-5l-3.7 2.8C3.5 21.4 7.4 24 12 24z"
                    />
                  </svg>
                  <span>
                    Continue with Google as {intent === 'driver' ? 'Driver Partner' : 'Passenger'}
                  </span>
                </>
              )}
            </button>

            <p className="text-[11px] text-slate-500 leading-relaxed">
              By continuing, you acknowledge this MVP uses simulated ID, flight PNR, and payment workflows. Admin privileges are automatically enabled for the workspace owner account.
            </p>
          </div>
        </div>
      </main>
    </div>
  );
}
