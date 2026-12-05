import React, { useEffect, useState } from 'react';
import { APIProvider } from '@vis.gl/react-google-maps';
import {
  Car,
  Home,
  LayoutDashboard,
  LogOut,
  Menu,
  PlaneLanding,
  Settings,
  Shield,
  X,
} from 'lucide-react';
import { AuthProvider, useAuth } from './context/AuthContext.tsx';
import { BrandLogo } from './components/BrandLogo.tsx';
import { LandingPage } from './components/LandingPage.tsx';
import { AuthGatePage } from './components/AuthGatePage.tsx';
import { PassengerPortal } from './components/PassengerPortal.tsx';
import { DriverPortal } from './components/DriverPortal.tsx';
import { AdminPortal } from './components/AdminPortal.tsx';
import { ProfileSettingsPage } from './components/ProfileSettingsPage.tsx';
import { PublicTripTracker } from './components/PublicTripTracker.tsx';

type ActiveSection = 'landing' | 'auth' | 'passenger' | 'driver' | 'admin' | 'profile' | 'public_track';

function AppShell() {
  const { user, loading, logout } = useAuth();
  const [section, setSection] = useState<ActiveSection>('landing');
  const [authIntent, setAuthIntent] = useState<'passenger' | 'driver'>('passenger');
  const [shareToken, setShareToken] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Check URL for public share tracking token (?track=...)
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const token = params.get('track');
    if (token) {
      setShareToken(token);
      setSection('public_track');
    }
  }, []);

  // Redirect away from auth page once signed in
  useEffect(() => {
    if (user && section === 'auth') {
      setSection(authIntent);
    }
  }, [user, section, authIntent]);

  if (section === 'public_track' && shareToken) {
    return (
      <PublicTripTracker
        shareToken={shareToken}
        onExit={() => {
          const url = new URL(window.location.href);
          url.searchParams.delete('track');
          window.history.replaceState({}, '', url.toString());
          setShareToken(null);
          setSection(user ? 'passenger' : 'landing');
        }}
      />
    );
  }

  if (section === 'landing') {
    return (
      <LandingPage
        isAuthenticated={Boolean(user)}
        userName={user?.fullName}
        onPrimaryAction={() => {
          if (user) {
            setSection('passenger');
          } else {
            setAuthIntent('passenger');
            setSection('auth');
          }
        }}
        onBecomeDriver={() => {
          if (user) {
            setSection('driver');
          } else {
            setAuthIntent('driver');
            setSection('auth');
          }
        }}
      />
    );
  }

  if (section === 'auth' || (!loading && !user)) {
    return (
      <AuthGatePage
        initialIntent={authIntent}
        onBack={() => setSection('landing')}
        onSuccess={(intent) => setSection(intent)}
      />
    );
  }

  if (loading) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <p className="text-sm font-medium text-slate-600">Loading FLYPOOL workspace...</p>
      </div>
    );
  }

  const isAdmin = user?.role === 'admin';

  const navItems: Array<{
    id: ActiveSection;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'passenger', label: 'Passenger Pool', icon: PlaneLanding },
    { id: 'driver', label: 'Driver Console', icon: Car },
    ...(isAdmin ? [{ id: 'admin' as ActiveSection, label: 'Admin Operations', icon: Shield }] : []),
    { id: 'profile', label: 'Profile & Settings', icon: Settings },
  ];

  const handleOpenPublicTracker = (token: string) => {
    setShareToken(token);
    setSection('public_track');
  };

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 bg-navy-950 text-white shrink-0 border-r border-navy-900">
        <div className="h-16 px-5 flex items-center border-b border-white/10">
          <button
            type="button"
            onClick={() => setSection('landing')}
            className="cursor-pointer"
          >
            <BrandLogo inverted size="sm" />
          </button>
        </div>

        <nav className="flex-1 p-4 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            const active = section === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setSection(item.id)}
                className={`w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-sky-600 text-white'
                    : 'text-slate-300 hover:bg-white/10 hover:text-white'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}

          <div className="pt-4 mt-4 border-t border-white/10">
            <button
              type="button"
              onClick={() => setSection('landing')}
              className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-lg text-sm font-medium text-slate-400 hover:bg-white/10 hover:text-white transition-colors whitespace-nowrap cursor-pointer"
            >
              <Home className="w-4 h-4 shrink-0" />
              <span>Landing Page</span>
            </button>
          </div>
        </nav>

        <div className="p-4 border-t border-white/10 space-y-3">
          <div className="px-2">
            <p className="text-xs font-semibold text-white truncate">{user?.fullName}</p>
            <p className="text-[11px] text-slate-400 truncate">{user?.email}</p>
            <p className="text-[11px] font-mono text-sky-400 mt-0.5 uppercase">{user?.role}</p>
          </div>
          <button
            type="button"
            onClick={() => {
              void logout().then(() => setSection('landing'));
            }}
            className="w-full flex items-center justify-center gap-2 px-3 py-2 text-xs font-semibold text-slate-200 bg-white/10 hover:bg-white/15 rounded-lg transition-colors cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            <span>Sign Out</span>
          </button>
        </div>
      </aside>

      {/* Mobile Top Header */}
      <header className="lg:hidden sticky top-0 z-30 bg-navy-950 text-white h-14 px-4 flex items-center justify-between border-b border-white/10">
        <button type="button" onClick={() => setSection('landing')} className="cursor-pointer">
          <BrandLogo inverted size="sm" />
        </button>
        <button
          type="button"
          onClick={() => setMobileMenuOpen((v) => !v)}
          className="p-2 text-white cursor-pointer"
          aria-label="Toggle navigation"
        >
          {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
        </button>
      </header>

      {mobileMenuOpen && (
        <div className="lg:hidden bg-navy-950 text-white border-b border-white/10 px-4 pb-4 space-y-1">
          {navItems.map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => {
                  setSection(item.id);
                  setMobileMenuOpen(false);
                }}
                className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium ${
                  section === item.id ? 'bg-sky-600 text-white' : 'text-slate-300'
                }`}
              >
                <Icon className="w-4 h-4" />
                <span>{item.label}</span>
              </button>
            );
          })}
          <button
            type="button"
            onClick={() => {
              setMobileMenuOpen(false);
              void logout().then(() => setSection('landing'));
            }}
            className="w-full flex items-center gap-2.5 px-3 py-2.5 rounded-lg text-sm font-medium text-red-300"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        <div className="hidden lg:flex h-16 bg-white border-b border-slate-200 px-8 items-center justify-between">
          <div className="flex items-center gap-2 text-xs text-slate-500">
            <LayoutDashboard className="w-3.5 h-3.5 text-sky-600" />
            <span>FLYPOOL Workspace</span>
            <span>/</span>
            <span className="font-semibold text-navy-900 capitalize">{section}</span>
          </div>
          <div className="flex items-center gap-4 text-xs text-slate-600">
            <span>Land Together. Ride Together. Pay Less.</span>
          </div>
        </div>

        <main className="flex-1 p-5 lg:p-8 max-w-7xl w-full mx-auto">
          {section === 'passenger' && (
            <PassengerPortal onOpenPublicTracker={handleOpenPublicTracker} />
          )}
          {section === 'driver' && <DriverPortal />}
          {section === 'admin' && isAdmin && <AdminPortal />}
          {section === 'profile' && <ProfileSettingsPage />}
        </main>
      </div>
    </div>
  );
}

export default function App() {
  const [gmpQuotaExceeded, setGmpQuotaExceeded] = useState(false);

  useEffect(() => {
    const onQuota = () => setGmpQuotaExceeded(true);
    window.addEventListener('gmp-quota-exceeded', onQuota);
    return () => window.removeEventListener('gmp-quota-exceeded', onQuota);
  }, []);

  const mapsApiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY || '';

  return (
    <APIProvider apiKey={mapsApiKey} language="en" region="IN">
      <AuthProvider>
        {gmpQuotaExceeded && (
          <div className="bg-amber-50 border-b border-amber-200 text-amber-900 px-4 py-2.5 text-xs md:text-sm text-center sticky top-0 z-50 shadow-sm">
            <span>
              Google Maps Platform quota reached. If you are the app owner, visit{' '}
              <a
                href="https://developers.google.com/maps/ai/ai-studio?utm_campaign=gmp_mcp_codeassist_v1_aistudio#quota_exceeded_errors"
                target="_blank"
                rel="noopener noreferrer"
                className="underline font-semibold text-amber-950 hover:text-amber-800"
              >
                maps developer site
              </a>{' '}
              for instructions to update your account.
            </span>
          </div>
        )}
        <AppShell />
      </AuthProvider>
    </APIProvider>
  );
}
