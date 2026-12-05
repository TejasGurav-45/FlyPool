import React, { useState } from 'react';
import { Bell, CheckCircle2, Lock, Plus, ShieldCheck, Trash2, UserCheck } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { INDIAN_AIRPORTS } from '../lib/airports.ts';

export function ProfileSettingsPage() {
  const {
    user,
    passengerProfile,
    emergencyContacts,
    notifications,
    apiFetch,
    refreshProfile,
  } = useAuth();

  const [fullName, setFullName] = useState(user?.fullName || '');
  const [phone, setPhone] = useState(user?.phone || '');
  const [frequentAirport, setFrequentAirport] = useState(passengerProfile?.frequentAirport || 'BOM');
  const [preferredSplit, setPreferredSplit] = useState<'equal' | 'distance'>(
    passengerProfile?.preferredSplitMethod || 'equal'
  );
  const [maxWait, setMaxWait] = useState(passengerProfile?.maxWaitMinutes || 35);
  const [privacySharePhone, setPrivacySharePhone] = useState(Boolean(user?.privacySharePhone));
  const [privacyLiveLoc, setPrivacyLiveLoc] = useState(user?.privacyLiveLocationConsent !== false);

  const [govtIdType, setGovtIdType] = useState('Aadhaar');
  const [govtIdLast4, setGovtIdLast4] = useState('');
  const [pnr, setPnr] = useState(passengerProfile?.pnrReference || '');

  const [contactName, setContactName] = useState('');
  const [contactRel, setContactRel] = useState('Family');
  const [contactPhone, setContactPhone] = useState('');

  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const showFeedback = (msg: string, isErr = false) => {
    if (isErr) {
      setErrorMsg(msg);
      setStatusMsg(null);
    } else {
      setStatusMsg(msg);
      setErrorMsg(null);
    }
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await apiFetch('/api/me/profile', {
        method: 'PUT',
        body: JSON.stringify({
          fullName,
          phone,
          frequentAirport,
          preferredSplitMethod: preferredSplit,
          maxWaitMinutes: maxWait,
          privacySharePhone,
          privacyLiveLocationConsent: privacyLiveLoc,
        }),
      });
      await refreshProfile();
      showFeedback('Profile, matching preferences, and privacy settings saved.');
    } catch (err) {
      showFeedback(err instanceof Error ? err.message : 'Failed to save profile.', true);
    } finally {
      setSaving(false);
    }
  };

  const handleVerifyId = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/me/verify-identity', {
        method: 'POST',
        body: JSON.stringify({ govtIdType, govtIdLast4 }),
      });
      setGovtIdLast4('');
      await refreshProfile();
      showFeedback('Simulated ID verification submitted. Admins can approve it in the Admin Console.');
    } catch (err) {
      showFeedback(err instanceof Error ? err.message : 'Verification submission failed.', true);
    }
  };

  const handleVerifyFlight = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/me/verify-flight', {
        method: 'POST',
        body: JSON.stringify({ pnrReference: pnr }),
      });
      await refreshProfile();
      showFeedback('Simulated flight PNR boarding check linked to your profile.');
    } catch (err) {
      showFeedback(err instanceof Error ? err.message : 'PNR verification failed.', true);
    }
  };

  const handleAddContact = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      await apiFetch('/api/me/emergency-contacts', {
        method: 'POST',
        body: JSON.stringify({
          name: contactName,
          relationship: contactRel,
          phone: contactPhone,
          notifyOnTripStart: true,
        }),
      });
      setContactName('');
      setContactPhone('');
      await refreshProfile();
      showFeedback('Trusted emergency contact saved.');
    } catch (err) {
      showFeedback(err instanceof Error ? err.message : 'Could not add contact.', true);
    }
  };

  const handleDeleteContact = async (id: number) => {
    try {
      await apiFetch(`/api/me/emergency-contacts/${id}`, { method: 'DELETE' });
      await refreshProfile();
    } catch (err) {
      showFeedback(err instanceof Error ? err.message : 'Could not delete contact.', true);
    }
  };

  const handleMarkAllRead = async () => {
    await apiFetch('/api/me/notifications/read', { method: 'PUT' });
    await refreshProfile();
  };

  return (
    <div className="space-y-8 max-w-5xl">
      <div>
        <h1 className="text-2xl font-bold text-navy-900">Profile, Verification & Privacy Settings</h1>
        <p className="text-sm text-slate-600 mt-1">
          Manage your airport preferences, simulated KYC & flight PNR verification, emergency contacts, and strict data privacy controls.
        </p>
      </div>

      {statusMsg && (
        <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-800">
          {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
          {errorMsg}
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Account & Privacy Form */}
        <form
          onSubmit={handleSaveProfile}
          className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5"
        >
          <div className="flex items-center justify-between border-b border-slate-100 pb-3">
            <h2 className="text-base font-bold text-navy-900">Personal & Matching Preferences</h2>
            <span className="text-xs font-mono text-slate-500">Role: {user?.role}</span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">Full Name</label>
              <input
                type="text"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                required
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-sky-600"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Mobile Number (Kept Private)
              </label>
              <input
                type="tel"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                placeholder="+91 98200 00000"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg focus:outline-none focus:border-sky-600"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Home / Frequent Airport
              </label>
              <select
                value={frequentAirport}
                onChange={(e) => setFrequentAirport(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-sky-600"
              >
                {INDIAN_AIRPORTS.map((a) => (
                  <option key={a.code} value={a.code}>
                    {a.shortName}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Default Fare Split Method
              </label>
              <select
                value={preferredSplit}
                onChange={(e) => setPreferredSplit(e.target.value as 'equal' | 'distance')}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white focus:outline-none focus:border-sky-600"
              >
                <option value="equal">Equal Split across seats</option>
                <option value="distance">Distance-Based Split</option>
              </select>
            </div>
          </div>

          <div>
            <div className="flex justify-between text-xs font-semibold text-slate-700 mb-1">
              <span>Maximum Acceptable Airport Waiting Time</span>
              <span className="font-mono tabular-nums text-navy-900">{maxWait} mins</span>
            </div>
            <input
              type="range"
              min={15}
              max={60}
              step={5}
              value={maxWait}
              onChange={(e) => setMaxWait(Number(e.target.value))}
              className="w-full accent-sky-600"
            />
          </div>

          <div className="pt-3 border-t border-slate-100 space-y-3">
            <div className="flex items-center gap-2 text-xs font-semibold text-navy-900">
              <Lock className="w-4 h-4 text-sky-600" />
              <span>Privacy Controls</span>
            </div>
            <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={!privacySharePhone}
                onChange={(e) => setPrivacySharePhone(!e.target.checked)}
                className="mt-0.5 accent-navy-900"
              />
              <span>
                Keep my phone number masked from co-passengers and public trip-sharing links (Recommended).
              </span>
            </label>
            <label className="flex items-start gap-2.5 text-xs text-slate-700 cursor-pointer">
              <input
                type="checkbox"
                checked={privacyLiveLoc}
                onChange={(e) => setPrivacyLiveLoc(e.target.checked)}
                className="mt-0.5 accent-navy-900"
              />
              <span>
                Consent to corridor live-location updates during active shared rides (revocable anytime).
              </span>
            </label>
          </div>

          <button
            type="submit"
            disabled={saving}
            className="px-5 py-2.5 text-sm font-semibold text-white bg-navy-900 hover:bg-navy-800 rounded-lg transition-colors cursor-pointer"
          >
            {saving ? 'Saving...' : 'Save Profile & Privacy'}
          </button>
        </form>

        {/* Identity & Flight PNR Verification Workflows */}
        <div className="lg:col-span-5 space-y-6">
          <form
            onSubmit={handleVerifyId}
            className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <UserCheck className="w-4 h-4 text-sky-600" />
                <h2 className="text-sm font-bold text-navy-900">Identity Verification (Demo)</h2>
              </div>
              <span
                className={`text-xs font-semibold ${
                  user?.verificationStatus === 'verified'
                    ? 'text-emerald-700'
                    : user?.verificationStatus === 'pending'
                    ? 'text-amber-700'
                    : 'text-slate-500'
                }`}
              >
                {user?.verificationStatus === 'verified'
                  ? 'Verified'
                  : user?.verificationStatus === 'pending'
                  ? 'Pending Review'
                  : 'Unverified'}
              </span>
            </div>
            <p className="text-xs text-slate-500 leading-relaxed">
              Simulated MVP KYC workflow. Do not enter sensitive full ID numbers—only select document type and 4 demo digits for review.
            </p>
            <div className="grid grid-cols-2 gap-3">
              <select
                value={govtIdType}
                onChange={(e) => setGovtIdType(e.target.value)}
                className="px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="Aadhaar">Aadhaar (Simulated)</option>
                <option value="PAN">PAN Card (Simulated)</option>
                <option value="Passport">Passport (Simulated)</option>
                <option value="DigiLocker">DigiLocker (Simulated)</option>
              </select>
              <input
                type="text"
                maxLength={4}
                value={govtIdLast4}
                onChange={(e) => setGovtIdLast4(e.target.value.replace(/\D/g, ''))}
                placeholder="Last 4 digits"
                className="px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                required
              />
            </div>
            <button
              type="submit"
              className="w-full py-2 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-lg transition-colors cursor-pointer"
            >
              Submit Simulated ID for Admin Verification
            </button>
          </form>

          <form
            onSubmit={handleVerifyFlight}
            className="bg-white border border-slate-200 rounded-xl p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-sky-600" />
                <h2 className="text-sm font-bold text-navy-900">Flight Ticket PNR Check (Demo)</h2>
              </div>
              {passengerProfile?.flightTicketVerified && (
                <span className="text-xs font-semibold text-emerald-700 inline-flex items-center gap-1">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Linked
                </span>
              )}
            </div>
            <p className="text-xs text-slate-500">
              Simulated airline PNR format check to confirm boarding eligibility before joining a flight pool.
            </p>
            <div className="flex gap-2">
              <input
                type="text"
                value={pnr}
                onChange={(e) => setPnr(e.target.value.toUpperCase())}
                placeholder="e.g. 6E8K2M"
                maxLength={8}
                className="flex-1 px-3 py-2 text-sm font-mono uppercase border border-slate-300 rounded-lg"
                required
              />
              <button
                type="submit"
                className="px-4 py-2 text-xs font-semibold text-white bg-navy-900 hover:bg-navy-800 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
              >
                Verify PNR
              </button>
            </div>
          </form>
        </div>
      </div>

      {/* Emergency Contacts & Notifications */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 className="text-base font-bold text-navy-900">Trusted Emergency Contacts</h2>
          <p className="text-xs text-slate-500">
            Contacts saved here receive your sanitized trip tracking link and Emergency SOS alerts.
          </p>

          <form onSubmit={handleAddContact} className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            <input
              type="text"
              value={contactName}
              onChange={(e) => setContactName(e.target.value)}
              placeholder="Contact Name"
              required
              className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
            <input
              type="text"
              value={contactRel}
              onChange={(e) => setContactRel(e.target.value)}
              placeholder="Relationship"
              required
              className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
            <input
              type="tel"
              value={contactPhone}
              onChange={(e) => setContactPhone(e.target.value)}
              placeholder="+91 98200 11223"
              required
              className="px-3 py-2 text-xs border border-slate-300 rounded-lg"
            />
            <button
              type="submit"
              className="sm:col-span-3 inline-flex items-center justify-center gap-1.5 py-2 text-xs font-semibold text-navy-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors cursor-pointer"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Add Emergency Contact</span>
            </button>
          </form>

          {emergencyContacts.length === 0 ? (
            <p className="text-xs text-slate-400 pt-2">
              No trusted contacts added yet. Add at least one contact before your next airport landing.
            </p>
          ) : (
            <ul className="divide-y divide-slate-100 border-t border-slate-100 pt-2">
              {emergencyContacts.map((c) => (
                <li key={c.id} className="py-2.5 flex items-center justify-between text-sm">
                  <div>
                    <p className="font-semibold text-navy-900 text-xs">{c.name}</p>
                    <p className="text-xs text-slate-500 font-mono">
                      {c.relationship} · {c.phone}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => void handleDeleteContact(c.id)}
                    className="text-slate-400 hover:text-red-600 p-1 cursor-pointer"
                    aria-label={`Remove ${c.name}`}
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="lg:col-span-6 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <Bell className="w-4 h-4 text-sky-600" />
              <h2 className="text-base font-bold text-navy-900">Account Notifications</h2>
            </div>
            {notifications.some((n) => !n.isRead) && (
              <button
                type="button"
                onClick={() => void handleMarkAllRead()}
                className="text-xs font-semibold text-sky-700 hover:underline cursor-pointer"
              >
                Mark all read
              </button>
            )}
          </div>

          {notifications.length === 0 ? (
            <p className="text-xs text-slate-400">No recent notifications.</p>
          ) : (
            <ul className="divide-y divide-slate-100 max-h-64 overflow-y-auto">
              {notifications.map((n) => (
                <li key={n.id} className="py-2.5">
                  <p className="text-xs font-semibold text-navy-900">
                    {n.title}{' '}
                    {!n.isRead && <span className="text-sky-600 font-normal">· New</span>}
                  </p>
                  <p className="text-xs text-slate-600 mt-0.5">{n.message}</p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
