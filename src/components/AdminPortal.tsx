import React, { useCallback, useEffect, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertTriangle, CheckCircle2, Settings, ShieldCheck, XCircle } from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';

interface AdminOverviewData {
  kpis: {
    totalPassengers: number;
    totalDrivers: number;
    totalBookings: number;
    activeSharedRides: number;
    completedRides: number;
    cancelledRides: number;
    platformRevenueInr: number;
    totalSavingsInr: number;
  };
  passengers: Array<{
    id: number;
    fullName: string;
    email: string;
    role: string;
    verificationStatus: string;
    govtIdType: string | null;
    govtIdLast4: string | null;
    createdAt: string;
  }>;
  drivers: Array<{
    id: number;
    fullName: string;
    email: string;
    licenseNumber: string;
    verificationStatus: string;
    isAvailable: boolean;
    currentAirport: string;
    ratingAvg: number;
    completedTrips: number;
    totalEarningsInr: number;
    vehicle: {
      makeModel: string;
      registrationNumber: string;
      vehicleType: string;
    } | null;
  }>;
  bookings: Array<{
    id: number;
    bookingRef: string;
    passengerName: string;
    groupCode: string;
    corridorName: string;
    fareAmountInr: number;
    savingsInr: number;
    commissionInr: number;
    splitMethod: string;
    status: string;
    sosTriggered: boolean;
  }>;
  safetyReports: Array<{
    id: number;
    reporterName: string;
    reportType: string;
    severity: string;
    summary: string;
    status: string;
    createdAt: string;
  }>;
  corridorAnalytics: Array<{
    corridor: string;
    rides: number;
    revenue: number;
  }>;
  config: {
    commissionPct: number;
    maxDetourRatio: number;
    maxWaitMinutes: number;
    maxArrivalWindowMins: number;
    baseAirportFareInr: number;
    perKmRateInr: number;
  };
}

type AdminTab = 'overview' | 'verifications' | 'bookings' | 'safety' | 'config';

export function AdminPortal() {
  const { apiFetch } = useAuth();
  const [data, setData] = useState<AdminOverviewData | null>(null);
  const [tab, setTab] = useState<AdminTab>('overview');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [bookingSearch, setBookingSearch] = useState('');

  // Config form state
  const [commissionPct, setCommissionPct] = useState(12);
  const [maxDetourRatio, setMaxDetourRatio] = useState(0.38);
  const [maxWaitMinutes, setMaxWaitMinutes] = useState(40);
  const [baseFare, setBaseFare] = useState(180);
  const [perKmRate, setPerKmRate] = useState(24);
  const [savingConfig, setSavingConfig] = useState(false);

  const loadOverview = useCallback(async () => {
    try {
      const res = await apiFetch<AdminOverviewData>('/api/admin/overview');
      setData(res);
      setCommissionPct(res.config.commissionPct);
      setMaxDetourRatio(res.config.maxDetourRatio);
      setMaxWaitMinutes(res.config.maxWaitMinutes);
      setBaseFare(res.config.baseAirportFareInr);
      setPerKmRate(res.config.perKmRateInr);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load admin console.');
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const handleVerifyPassenger = async (userId: number, status: 'verified' | 'rejected') => {
    try {
      await apiFetch(`/api/admin/users/${userId}/verify`, {
        method: 'PUT',
        body: JSON.stringify({ status }),
      });
      setNotice(`Passenger verification updated to ${status}.`);
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update passenger status.');
    }
  };

  const handleVerifyDriver = async (driverId: number, status: 'verified' | 'rejected') => {
    try {
      await apiFetch(`/api/admin/drivers/${driverId}/verify`, {
        method: 'PUT',
        body: JSON.stringify({ status }),
      });
      setNotice(`Driver verification updated to ${status}.`);
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update driver status.');
    }
  };

  const handleUpdateReport = async (reportId: number, status: 'open' | 'investigating' | 'resolved') => {
    try {
      await apiFetch(`/api/admin/safety-reports/${reportId}`, {
        method: 'PUT',
        body: JSON.stringify({ status }),
      });
      setNotice(`Safety report #${reportId} marked ${status}.`);
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to update report.');
    }
  };

  const handleSaveConfig = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingConfig(true);
    try {
      await apiFetch('/api/admin/config', {
        method: 'PUT',
        body: JSON.stringify({
          commissionPct,
          maxDetourRatio,
          maxWaitMinutes,
          maxArrivalWindowMins: maxWaitMinutes + 5,
          baseAirportFareInr: baseFare,
          perKmRateInr: perKmRate,
        }),
      });
      setNotice('Live matching engine thresholds and commission settings saved to PostgreSQL.');
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save settings.');
    } finally {
      setSavingConfig(false);
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-24 bg-slate-100 rounded-xl animate-pulse" />
        <div className="h-72 bg-slate-100 rounded-xl animate-pulse" />
      </div>
    );
  }

  if (error && !data) {
    return (
      <div className="bg-white border border-red-200 rounded-xl p-8 text-center">
        <p className="text-sm font-semibold text-red-700">{error}</p>
      </div>
    );
  }

  if (!data) return null;

  const filteredBookings = data.bookings.filter(
    (b) =>
      b.bookingRef.toLowerCase().includes(bookingSearch.toLowerCase()) ||
      b.passengerName.toLowerCase().includes(bookingSearch.toLowerCase()) ||
      b.corridorName.toLowerCase().includes(bookingSearch.toLowerCase())
  );

  return (
    <div className="space-y-6">
      {/* Header + Sub-nav */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-2xl font-bold text-navy-900">FLYPOOL Operations & Admin Console</h1>
          <p className="text-xs text-slate-500 mt-0.5">
            Live PostgreSQL metrics, KYC/driver verification queues, fraud & SOS monitoring, and matching algorithm tuning.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200 overflow-x-auto">
          {(
            [
              { id: 'overview', label: 'Analytics' },
              { id: 'verifications', label: 'Verifications' },
              { id: 'bookings', label: 'Bookings' },
              { id: 'safety', label: `Safety & Fraud (${data.safetyReports.filter((r) => r.status !== 'resolved').length})` },
              { id: 'config', label: 'Matching Rules' },
            ] as Array<{ id: AdminTab; label: string }>
          ).map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                tab === t.id ? 'bg-white text-navy-900 shadow-xs' : 'text-slate-600 hover:text-navy-900'
              }`}
            >
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {notice && (
        <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-800">
          {notice}
        </div>
      )}
      {error && (
        <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* KPI Grid (Always Visible) */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Registered Passengers</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-navy-900 mt-1">
            {data.kpis.totalPassengers}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Registered Drivers</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-navy-900 mt-1">
            {data.kpis.totalDrivers}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Bookings (Active / Done / Canc)</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-navy-900 mt-1">
            {data.kpis.totalBookings}
          </p>
          <p className="text-[11px] font-mono text-slate-500 mt-0.5">
            {data.kpis.activeSharedRides} active · {data.kpis.completedRides} done · {data.kpis.cancelledRides} canc
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-4">
          <p className="text-xs text-slate-500">Platform Commission Revenue</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-sky-700 mt-1">
            ₹{data.kpis.platformRevenueInr.toLocaleString('en-IN')}
          </p>
          <p className="text-[11px] font-mono text-emerald-700 mt-0.5">
            ₹{data.kpis.totalSavingsInr.toLocaleString('en-IN')} saved by flyers
          </p>
        </div>
      </div>

      {/* TAB 1: ANALYTICS OVERVIEW */}
      {tab === 'overview' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h2 className="text-base font-bold text-navy-900">
              Corridor Volume & Commission Revenue (Illustrative INR)
            </h2>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={data.corridorAnalytics}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="corridor" tick={{ fontSize: 11, fill: '#475569' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#475569' }} />
                  <Tooltip />
                  <Bar dataKey="revenue" name="Platform Revenue (₹)" fill="#0284C7" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>

          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h2 className="text-base font-bold text-navy-900">Operational Queue Summary</h2>
            <div className="divide-y divide-slate-100 text-sm">
              <div className="py-3 flex items-center justify-between">
                <span className="text-slate-600">Pending Passenger KYC</span>
                <span className="font-mono font-bold text-amber-700">
                  {data.passengers.filter((p) => p.verificationStatus === 'pending').length}
                </span>
              </div>
              <div className="py-3 flex items-center justify-between">
                <span className="text-slate-600">Pending Driver Verification</span>
                <span className="font-mono font-bold text-amber-700">
                  {data.drivers.filter((d) => d.verificationStatus === 'pending').length}
                </span>
              </div>
              <div className="py-3 flex items-center justify-between">
                <span className="text-slate-600">Open SOS / Fraud Alerts</span>
                <span className="font-mono font-bold text-red-700">
                  {data.safetyReports.filter((r) => r.status !== 'resolved').length}
                </span>
              </div>
              <div className="py-3 flex items-center justify-between">
                <span className="text-slate-600">Active Commission Rate</span>
                <span className="font-mono font-bold text-navy-900">
                  {data.config.commissionPct}%
                </span>
              </div>
              <div className="py-3 flex items-center justify-between">
                <span className="text-slate-600">Max Route Detour Ratio</span>
                <span className="font-mono font-bold text-navy-900">
                  {Math.round(data.config.maxDetourRatio * 100)}%
                </span>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* TAB 2: PASSENGER & DRIVER VERIFICATION MANAGEMENT */}
      {tab === 'verifications' && (
        <div className="space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h2 className="text-base font-bold text-navy-900">Driver Document Verification Queue</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="py-2 pr-4 font-semibold">Driver</th>
                    <th className="py-2 pr-4 font-semibold">Licence & Vehicle</th>
                    <th className="py-2 pr-4 font-semibold">Airport</th>
                    <th className="py-2 pr-4 font-semibold">Status</th>
                    <th className="py-2 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.drivers.map((d) => (
                    <tr key={d.id} className="hover:bg-slate-50">
                      <td className="py-3 pr-4">
                        <p className="font-semibold text-navy-900">{d.fullName}</p>
                        <p className="text-slate-500">{d.email}</p>
                      </td>
                      <td className="py-3 pr-4 font-mono">
                        <p className="text-navy-900">{d.licenseNumber}</p>
                        <p className="text-slate-500">
                          {d.vehicle ? `${d.vehicle.makeModel} · ${d.vehicle.registrationNumber}` : 'No vehicle'}
                        </p>
                      </td>
                      <td className="py-3 pr-4 font-mono">{d.currentAirport}</td>
                      <td className="py-3 pr-4">
                        <span
                          className={`font-semibold capitalize ${
                            d.verificationStatus === 'verified'
                              ? 'text-emerald-700'
                              : d.verificationStatus === 'pending'
                              ? 'text-amber-700'
                              : 'text-red-700'
                          }`}
                        >
                          {d.verificationStatus}
                        </span>
                      </td>
                      <td className="py-3 text-right space-x-2 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => void handleVerifyDriver(d.id, 'verified')}
                          className="px-2.5 py-1 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-md cursor-pointer"
                        >
                          Approve
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleVerifyDriver(d.id, 'rejected')}
                          className="px-2.5 py-1 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-md cursor-pointer"
                        >
                          Reject
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h2 className="text-base font-bold text-navy-900">Passenger Identity Verification Management</h2>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="py-2 pr-4 font-semibold">Passenger</th>
                    <th className="py-2 pr-4 font-semibold">Document (Masked)</th>
                    <th className="py-2 pr-4 font-semibold">Role</th>
                    <th className="py-2 pr-4 font-semibold">Status</th>
                    <th className="py-2 font-semibold text-right">Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {data.passengers.map((p) => (
                    <tr key={p.id} className="hover:bg-slate-50">
                      <td className="py-3 pr-4">
                        <p className="font-semibold text-navy-900">{p.fullName}</p>
                        <p className="text-slate-500">{p.email}</p>
                      </td>
                      <td className="py-3 pr-4 font-mono text-slate-600">
                        {p.govtIdType ? `${p.govtIdType} · ****${p.govtIdLast4}` : 'Not submitted'}
                      </td>
                      <td className="py-3 pr-4 capitalize">{p.role}</td>
                      <td className="py-3 pr-4">
                        <span
                          className={`font-semibold capitalize ${
                            p.verificationStatus === 'verified'
                              ? 'text-emerald-700'
                              : p.verificationStatus === 'pending'
                              ? 'text-amber-700'
                              : 'text-slate-500'
                          }`}
                        >
                          {p.verificationStatus}
                        </span>
                      </td>
                      <td className="py-3 text-right space-x-2 whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => void handleVerifyPassenger(p.id, 'verified')}
                          className="px-2.5 py-1 text-xs font-semibold text-white bg-navy-900 hover:bg-navy-800 rounded-md cursor-pointer"
                        >
                          Verify
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleVerifyPassenger(p.id, 'rejected')}
                          className="px-2.5 py-1 text-xs font-semibold text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
                        >
                          Flag
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </div>
      )}

      {/* TAB 3: BOOKING MANAGEMENT */}
      {tab === 'bookings' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-base font-bold text-navy-900">All Platform Bookings</h2>
            <input
              type="text"
              value={bookingSearch}
              onChange={(e) => setBookingSearch(e.target.value)}
              placeholder="Filter by ref, passenger, corridor..."
              className="px-3 py-1.5 text-xs border border-slate-300 rounded-lg w-64"
            />
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="py-2 pr-4 font-semibold">Ref</th>
                  <th className="py-2 pr-4 font-semibold">Passenger</th>
                  <th className="py-2 pr-4 font-semibold">Pool & Corridor</th>
                  <th className="py-2 pr-4 font-semibold">Split</th>
                  <th className="py-2 pr-4 font-semibold text-right">Fare</th>
                  <th className="py-2 pr-4 font-semibold text-right">Commission</th>
                  <th className="py-2 font-semibold">Status</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {filteredBookings.map((b) => (
                  <tr key={b.id} className="hover:bg-slate-50">
                    <td className="py-3 pr-4 font-mono font-semibold text-navy-900">
                      {b.bookingRef}
                    </td>
                    <td className="py-3 pr-4 font-medium text-slate-800">{b.passengerName}</td>
                    <td className="py-3 pr-4">
                      <span className="font-mono text-sky-700">{b.groupCode}</span> · {b.corridorName}
                    </td>
                    <td className="py-3 pr-4 capitalize text-slate-600">{b.splitMethod}</td>
                    <td className="py-3 pr-4 text-right font-mono tabular-nums font-semibold">
                      ₹{b.fareAmountInr}
                    </td>
                    <td className="py-3 pr-4 text-right font-mono tabular-nums text-sky-700">
                      ₹{b.commissionInr}
                    </td>
                    <td className="py-3 capitalize font-medium">
                      <span className={b.sosTriggered ? 'text-red-700 font-bold' : 'text-slate-700'}>
                        {b.sosTriggered ? 'SOS FLAGGED' : b.status.replace('_', ' ')}
                      </span>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* TAB 4: FRAUD, SOS & COMPLAINT MONITORING */}
      {tab === 'safety' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center gap-2">
            <AlertTriangle className="w-4 h-4 text-red-600" />
            <h2 className="text-base font-bold text-navy-900">
              Fraud, SOS & Complaint Monitoring Desk
            </h2>
          </div>

          <div className="space-y-3">
            {data.safetyReports.map((rep) => (
              <div
                key={rep.id}
                className="border border-slate-200 rounded-lg p-4 flex flex-wrap items-center justify-between gap-4"
              >
                <div className="space-y-1 max-w-2xl">
                  <div className="flex items-center gap-2 text-xs font-mono">
                    <span
                      className={`font-bold uppercase ${
                        rep.severity === 'high'
                          ? 'text-red-700'
                          : rep.severity === 'medium'
                          ? 'text-amber-700'
                          : 'text-slate-600'
                      }`}
                    >
                      {rep.reportType} · {rep.severity} severity
                    </span>
                    <span className="text-slate-400">·</span>
                    <span className="text-slate-600">Reported by {rep.reporterName}</span>
                  </div>
                  <p className="text-sm text-navy-900">{rep.summary}</p>
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold capitalize text-slate-600 mr-2">
                    Status: {rep.status}
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleUpdateReport(rep.id, 'investigating')}
                    className="px-2.5 py-1.5 text-xs font-semibold text-amber-800 bg-amber-50 hover:bg-amber-100 border border-amber-200 rounded-md cursor-pointer"
                  >
                    Investigate
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleUpdateReport(rep.id, 'resolved')}
                    className="px-2.5 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-md cursor-pointer"
                  >
                    Resolve
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* TAB 5: CONFIGURABLE MATCHING ENGINE & COMMISSION */}
      {tab === 'config' && (
        <form
          onSubmit={handleSaveConfig}
          className="max-w-2xl bg-white border border-slate-200 rounded-xl p-6 space-y-5"
        >
          <div className="flex items-center gap-2 border-b border-slate-100 pb-3">
            <Settings className="w-4 h-4 text-sky-600" />
            <h2 className="text-base font-bold text-navy-900">
              Configurable Matching Engine & Commission Settings
            </h2>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Platform Commission (%)
              </label>
              <input
                type="number"
                min={5}
                max={30}
                step={0.5}
                value={commissionPct}
                onChange={(e) => setCommissionPct(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Max Allowed Detour Ratio (e.g. 0.38 = 38%)
              </label>
              <input
                type="number"
                min={0.15}
                max={0.6}
                step={0.02}
                value={maxDetourRatio}
                onChange={(e) => setMaxDetourRatio(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Max Passenger Wait Ceiling (mins)
              </label>
              <input
                type="number"
                min={15}
                max={90}
                step={5}
                value={maxWaitMinutes}
                onChange={(e) => setMaxWaitMinutes(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Base Airport Pickup Fee (₹)
              </label>
              <input
                type="number"
                min={100}
                max={400}
                step={10}
                value={baseFare}
                onChange={(e) => setBaseFare(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Illustrative Per-KM Rate (₹)
              </label>
              <input
                type="number"
                min={14}
                max={50}
                step={1}
                value={perKmRate}
                onChange={(e) => setPerKmRate(Number(e.target.value))}
                className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <button
            type="submit"
            disabled={savingConfig}
            className="px-5 py-2.5 text-sm font-semibold text-white bg-navy-900 hover:bg-navy-800 rounded-lg cursor-pointer"
          >
            {savingConfig ? 'Saving Parameters...' : 'Save Matching & Pricing Config'}
          </button>
        </form>
      )}
    </div>
  );
}
