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
import {
  Car,
  CheckCircle2,
  Clock,
  IndianRupee,
  MapPin,
  Navigation,
  Power,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { INDIAN_AIRPORTS } from '../lib/airports.ts';
import { CorridorRouteMap } from './maps/CorridorRouteMap.tsx';

interface DriverGroupStop {
  id: number;
  destinationName: string;
  destinationArea: string;
  destinationLat: number;
  destinationLng: number;
  dropOrder: number;
  passengerCount: number;
  flightNumber: string;
}

interface DriverRideGroup {
  id: number;
  groupCode: string;
  airportCode: string;
  terminal: string;
  flightNumbers: string;
  corridorName: string;
  pickupZone: string;
  estimatedPickupTime: string;
  occupiedSeats: number;
  maxSeats: number;
  totalFareInr: number;
  platformCommissionPct: number;
  driverEarningsInr: number;
  routeDistanceKm: number;
  routeDurationMins: number;
  status: string;
  currentLat: number;
  currentLng: number;
  stops: DriverGroupStop[];
}

interface DriverDashboardData {
  registered: boolean;
  driverProfile: {
    id: number;
    licenseNumber: string;
    licenseVerified: boolean;
    aadhaarVerified: boolean;
    policeClearanceVerified: boolean;
    verificationStatus: string;
    isAvailable: boolean;
    currentAirport: string;
    ratingAvg: number;
    completedTrips: number;
    totalEarningsInr: number;
  } | null;
  vehicle: {
    id: number;
    makeModel: string;
    registrationNumber: string;
    vehicleType: string;
    seatCapacity: number;
    luggageCapacity: number;
    color: string;
    rcVerified: boolean;
    insuranceValidUntil: string;
  } | null;
  incomingRequests: DriverRideGroup[];
  activeTrips: DriverRideGroup[];
  completedTrips: DriverRideGroup[];
  earningsSummary: {
    totalEarningsInr: number;
    completedTripsCount: number;
    pendingPayoutInr: number;
    ratingAvg: number;
  };
}

export function DriverPortal() {
  const { apiFetch, refreshProfile } = useAuth();
  const [data, setData] = useState<DriverDashboardData | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [skippedIds, setSkippedIds] = useState<number[]>([]);
  const [selectedMapGroup, setSelectedMapGroup] = useState<DriverRideGroup | null>(null);

  // Registration form
  const [licenseNumber, setLicenseNumber] = useState('MH02-2021-0098412');
  const [currentAirport, setCurrentAirport] = useState('BOM');
  const [makeModel, setMakeModel] = useState('Maruti Ertiga ZXi CNG');
  const [registrationNumber, setRegistrationNumber] = useState('');
  const [vehicleType, setVehicleType] = useState('suv');
  const [color, setColor] = useState('Pearl White');
  const [submitting, setSubmitting] = useState(false);

  const loadDashboard = useCallback(async () => {
    try {
      const res = await apiFetch<DriverDashboardData>('/api/driver/dashboard');
      setData(res);
      if (res.activeTrips.length > 0) {
        setSelectedMapGroup(res.activeTrips[0]);
      } else if (res.incomingRequests.length > 0) {
        setSelectedMapGroup(res.incomingRequests[0]);
      }
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load driver dashboard.');
    } finally {
      setLoading(false);
    }
  }, [apiFetch]);

  useEffect(() => {
    void loadDashboard();
  }, [loadDashboard]);

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      await apiFetch('/api/driver/register', {
        method: 'POST',
        body: JSON.stringify({
          licenseNumber,
          currentAirport,
          makeModel,
          registrationNumber,
          vehicleType,
          color,
        }),
      });
      await refreshProfile();
      await loadDashboard();
      setFeedback('Driver partner profile and vehicle saved! You can now view and accept airport pools.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Driver registration failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleAvailability = async () => {
    if (!data?.driverProfile) return;
    try {
      await apiFetch('/api/driver/availability', {
        method: 'PUT',
        body: JSON.stringify({
          isAvailable: !data.driverProfile.isAvailable,
          currentAirport: data.driverProfile.currentAirport,
        }),
      });
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to toggle availability.');
    }
  };

  const handleAirportSwitch = async (airport: string) => {
    if (!data?.driverProfile) return;
    try {
      await apiFetch('/api/driver/availability', {
        method: 'PUT',
        body: JSON.stringify({
          isAvailable: data.driverProfile.isAvailable,
          currentAirport: airport,
        }),
      });
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to switch airport.');
    }
  };

  const handleAcceptRequest = async (groupId: number) => {
    try {
      await apiFetch(`/api/driver/groups/${groupId}/accept`, { method: 'POST' });
      setFeedback('Shared airport ride accepted! Passengers have been notified with your vehicle details.');
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not accept ride.');
    }
  };

  const handleAdvanceStatus = async (groupId: number, nextStatus: string) => {
    try {
      await apiFetch(`/api/driver/groups/${groupId}/status`, {
        method: 'PUT',
        body: JSON.stringify({ status: nextStatus }),
      });
      setFeedback(`Trip updated to ${nextStatus.replace('_', ' ')}.`);
      await loadDashboard();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to update trip status.');
    }
  };

  if (loading) {
    return (
      <div className="space-y-4">
        <div className="h-24 bg-slate-100 rounded-xl animate-pulse" />
        <div className="h-64 bg-slate-100 rounded-xl animate-pulse" />
      </div>
    );
  }

  if (!data?.registered) {
    return (
      <div className="max-w-3xl space-y-6">
        <div>
          <h1 className="text-2xl font-bold text-navy-900">Driver Partner Onboarding</h1>
          <p className="text-sm text-slate-600 mt-1">
            Register your commercial cab and driving licence to receive pre-pooled, full-fare airport corridor transfers.
          </p>
        </div>

        {error && (
          <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
            {error}
          </div>
        )}

        <form
          onSubmit={handleRegister}
          className="bg-white border border-slate-200 rounded-xl p-6 space-y-5"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Commercial Driving Licence Number
              </label>
              <input
                type="text"
                value={licenseNumber}
                onChange={(e) => setLicenseNumber(e.target.value)}
                required
                placeholder="MH02-2021-0098412"
                className="w-full px-3 py-2 text-sm font-mono uppercase border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Primary Operating Airport
              </label>
              <select
                value={currentAirport}
                onChange={(e) => setCurrentAirport(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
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
                Vehicle Make & Model
              </label>
              <input
                type="text"
                value={makeModel}
                onChange={(e) => setMakeModel(e.target.value)}
                required
                placeholder="Toyota Innova Hycross / Hyundai Aura"
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Registration Plate Number
              </label>
              <input
                type="text"
                value={registrationNumber}
                onChange={(e) => setRegistrationNumber(e.target.value.toUpperCase())}
                required
                placeholder="MH-02-FP-7741"
                className="w-full px-3 py-2 text-sm font-mono uppercase border border-slate-300 rounded-lg"
              />
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Vehicle Category
              </label>
              <select
                value={vehicleType}
                onChange={(e) => setVehicleType(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="sedan">Executive Sedan (4 seats · 4 bags)</option>
                <option value="suv">SUV / MPV (6 seats · 6 bags)</option>
                <option value="ev_sedan">Electric Sedan (4 seats · 3 bags)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Exterior Color
              </label>
              <input
                type="text"
                value={color}
                onChange={(e) => setColor(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg"
              />
            </div>
          </div>

          <p className="text-xs text-slate-500">
            Note: In this MVP, document verification (DL, Aadhaar, Police Clearance) is simulated and reviewed by platform admins in the Admin Dashboard.
          </p>

          <button
            type="submit"
            disabled={submitting}
            className="px-6 py-2.5 text-sm font-semibold text-white bg-navy-900 hover:bg-navy-800 rounded-lg transition-colors cursor-pointer"
          >
            {submitting ? 'Registering Vehicle...' : 'Complete Driver Partner Registration'}
          </button>
        </form>
      </div>
    );
  }

  const drv = data.driverProfile!;
  const veh = data.vehicle;
  const visibleIncoming = data.incomingRequests.filter((r) => !skippedIds.includes(r.id));

  const earningsChartData =
    data.completedTrips.length > 0
      ? data.completedTrips.slice(0, 6).map((t) => ({
          code: t.groupCode.slice(-4),
          earnings: t.driverEarningsInr,
          fare: t.totalFareInr,
        }))
      : [
          { code: 'Mon', earnings: 2450, fare: 2780 },
          { code: 'Tue', earnings: 3120, fare: 3545 },
          { code: 'Wed', earnings: 2890, fare: 3284 },
          { code: 'Thu', earnings: 3640, fare: 4136 },
        ];

  return (
    <div className="space-y-6">
      {/* Header + Availability Bar */}
      <div className="flex flex-wrap items-center justify-between gap-4 bg-white border border-slate-200 rounded-xl p-5">
        <div>
          <h1 className="text-xl font-bold text-navy-900">Driver Partner Console</h1>
          <p className="text-xs text-slate-500 mt-0.5 font-mono">
            {veh?.makeModel} · {veh?.registrationNumber} · DL {drv.licenseNumber}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3">
          <select
            value={drv.currentAirport}
            onChange={(e) => void handleAirportSwitch(e.target.value)}
            className="px-3 py-2 text-xs font-semibold border border-slate-300 rounded-lg bg-white text-navy-900"
          >
            {INDIAN_AIRPORTS.map((a) => (
              <option key={a.code} value={a.code}>
                Airport: {a.code}
              </option>
            ))}
          </select>

          <button
            type="button"
            onClick={() => void handleToggleAvailability()}
            className={`inline-flex items-center gap-2 px-4 py-2 text-xs font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              drv.isAvailable
                ? 'bg-emerald-700 text-white hover:bg-emerald-800'
                : 'bg-slate-200 text-slate-800 hover:bg-slate-300'
            }`}
          >
            <Power className="w-3.5 h-3.5" />
            <span>{drv.isAvailable ? 'Online · Receiving Pools' : 'Offline'}</span>
          </button>
        </div>
      </div>

      {feedback && (
        <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-800">
          {feedback}
        </div>
      )}
      {error && (
        <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
          {error}
        </div>
      )}

      {/* Earnings & Verification KPI Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">Total Net Earnings (Demo)</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-navy-900 mt-1">
            ₹{data.earningsSummary.totalEarningsInr.toLocaleString('en-IN')}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">Active Trip Expected Payout</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-sky-700 mt-1">
            ₹{data.earningsSummary.pendingPayoutInr.toLocaleString('en-IN')}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">Completed Shared Trips</p>
          <p className="text-2xl font-bold font-mono tabular-nums text-navy-900 mt-1">
            {data.earningsSummary.completedTripsCount}
          </p>
        </div>
        <div className="bg-white border border-slate-200 rounded-xl p-5">
          <p className="text-xs text-slate-500">Document Verification</p>
          <p
            className={`text-sm font-bold mt-2 capitalize ${
              drv.verificationStatus === 'verified' ? 'text-emerald-700' : 'text-amber-700'
            }`}
          >
            {drv.verificationStatus} · Rating {drv.ratingAvg.toFixed(2)}★
          </p>
        </div>
      </div>

      {/* Document Checklist Strip */}
      <div className="bg-white border border-slate-200 rounded-xl p-4 flex flex-wrap items-center justify-between gap-4 text-xs">
        <div className="flex items-center gap-2 font-semibold text-navy-900">
          <ShieldCheck className="w-4 h-4 text-sky-600" />
          <span>Compliance Documents (Simulated Verification):</span>
        </div>
        <div className="flex flex-wrap items-center gap-5 text-slate-600">
          <span>
            Driving Licence:{' '}
            <strong className={drv.licenseVerified ? 'text-emerald-700' : 'text-amber-700'}>
              {drv.licenseVerified ? 'Verified' : 'Pending'}
            </strong>
          </span>
          <span>
            Aadhaar KYC:{' '}
            <strong className={drv.aadhaarVerified ? 'text-emerald-700' : 'text-amber-700'}>
              {drv.aadhaarVerified ? 'Verified' : 'Pending'}
            </strong>
          </span>
          <span>
            Police Clearance:{' '}
            <strong className={drv.policeClearanceVerified ? 'text-emerald-700' : 'text-amber-700'}>
              {drv.policeClearanceVerified ? 'Verified' : 'Pending'}
            </strong>
          </span>
          <span>
            Vehicle RC & Insurance:{' '}
            <strong className="text-emerald-700">Valid until {veh?.insuranceValidUntil}</strong>
          </span>
        </div>
      </div>

      {/* Main Split: Active & Incoming Requests + Route Map */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 space-y-6">
          {/* Active Trips */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h2 className="text-base font-bold text-navy-900">
              Active Assigned Trips ({data.activeTrips.length})
            </h2>

            {data.activeTrips.length === 0 ? (
              <p className="text-sm text-slate-500">
                No active trips assigned right now. Accept an incoming shared airport pool below to start earning.
              </p>
            ) : (
              <div className="space-y-4">
                {data.activeTrips.map((trip) => (
                  <div
                    key={trip.id}
                    className="border border-slate-200 rounded-lg p-4 space-y-3 bg-slate-50/50"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-mono text-sky-700 font-semibold">
                          {trip.groupCode} · {trip.flightNumbers} · {trip.status.replace('_', ' ').toUpperCase()}
                        </p>
                        <h3 className="text-sm font-bold text-navy-900 mt-0.5">
                          {trip.corridorName}
                        </h3>
                      </div>
                      <div className="text-right">
                        <p className="text-xs text-slate-500">Your Payout</p>
                        <p className="text-base font-bold font-mono tabular-nums text-emerald-700">
                          ₹{trip.driverEarningsInr}
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600">
                      <span className="inline-flex items-center gap-1">
                        <MapPin className="w-3.5 h-3.5 text-sky-600" /> {trip.pickupZone}
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Users className="w-3.5 h-3.5 text-sky-600" /> {trip.occupiedSeats}/{trip.maxSeats} seats
                      </span>
                      <span className="inline-flex items-center gap-1 font-mono">
                        <Navigation className="w-3.5 h-3.5 text-sky-600" /> {trip.routeDistanceKm} km
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-200">
                      {trip.status === 'driver_assigned' && (
                        <button
                          type="button"
                          onClick={() => void handleAdvanceStatus(trip.id, 'driver_arriving')}
                          className="px-3.5 py-1.5 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-md cursor-pointer"
                        >
                          Mark Arriving at Terminal Bay
                        </button>
                      )}
                      {trip.status === 'driver_arriving' && (
                        <button
                          type="button"
                          onClick={() => void handleAdvanceStatus(trip.id, 'in_progress')}
                          className="px-3.5 py-1.5 text-xs font-semibold text-white bg-navy-900 hover:bg-navy-800 rounded-md cursor-pointer"
                        >
                          Start Shared Trip
                        </button>
                      )}
                      {trip.status === 'in_progress' && (
                        <button
                          type="button"
                          onClick={() => void handleAdvanceStatus(trip.id, 'completed')}
                          className="px-3.5 py-1.5 text-xs font-semibold text-white bg-emerald-700 hover:bg-emerald-800 rounded-md cursor-pointer"
                        >
                          Complete Trip & Record Earnings
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setSelectedMapGroup(trip)}
                        className="px-3 py-1.5 text-xs font-semibold text-navy-900 bg-white border border-slate-300 rounded-md hover:bg-slate-50 cursor-pointer"
                      >
                        View Route Map
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Incoming Shared Ride Requests */}
          <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
            <h2 className="text-base font-bold text-navy-900">
              Incoming Airport Ride Requests ({visibleIncoming.length})
            </h2>

            {visibleIncoming.length === 0 ? (
              <p className="text-sm text-slate-500">
                All currently forming pools at {drv.currentAirport} have drivers assigned. Check back shortly or create a passenger pool to test live dispatch.
              </p>
            ) : (
              <div className="space-y-4">
                {visibleIncoming.map((req) => (
                  <div
                    key={req.id}
                    className="border border-slate-200 rounded-lg p-4 space-y-3 hover:border-sky-400 transition-colors"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <p className="text-xs font-mono text-slate-500">
                          {req.groupCode} · {req.airportCode} {req.terminal} · Flight {req.flightNumbers}
                        </p>
                        <h3 className="text-sm font-bold text-navy-900 mt-0.5">
                          {req.corridorName}
                        </h3>
                      </div>
                      <div className="text-right">
                        <p className="text-xs text-slate-500">Expected Net Earnings</p>
                        <p className="text-base font-bold font-mono tabular-nums text-navy-900">
                          ₹{req.driverEarningsInr}
                        </p>
                        <p className="text-[11px] font-mono text-slate-500">
                          Total ₹{req.totalFareInr} (-{req.platformCommissionPct}% fee)
                        </p>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-4 text-xs text-slate-600">
                      <span className="inline-flex items-center gap-1">
                        <Users className="w-3.5 h-3.5 text-sky-600" /> {req.occupiedSeats} pax booked
                      </span>
                      <span className="inline-flex items-center gap-1">
                        <Clock className="w-3.5 h-3.5 text-sky-600" /> Pickup{' '}
                        {new Date(req.estimatedPickupTime).toLocaleTimeString('en-IN', {
                          hour: '2-digit',
                          minute: '2-digit',
                        })}
                      </span>
                      <span className="inline-flex items-center gap-1 font-mono">
                        <IndianRupee className="w-3.5 h-3.5 text-sky-600" /> {req.routeDistanceKm} km · ~{req.routeDurationMins}m
                      </span>
                    </div>

                    <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
                      <button
                        type="button"
                        onClick={() => void handleAcceptRequest(req.id)}
                        className="px-4 py-2 text-xs font-semibold text-white bg-navy-900 hover:bg-navy-800 rounded-md cursor-pointer"
                      >
                        Accept Shared Ride
                      </button>
                      <button
                        type="button"
                        onClick={() => setSkippedIds((prev) => [...prev, req.id])}
                        className="px-3.5 py-2 text-xs font-semibold text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-md cursor-pointer"
                      >
                        Reject / Skip
                      </button>
                      <button
                        type="button"
                        onClick={() => setSelectedMapGroup(req)}
                        className="px-3 py-2 text-xs font-semibold text-sky-700 hover:underline cursor-pointer"
                      >
                        Preview Corridor
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Route Map & Earnings Analytics */}
        <div className="lg:col-span-5 space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-bold text-navy-900">Corridor Route Preview</h2>
              {selectedMapGroup && (
                <span className="text-xs font-mono text-slate-500">{selectedMapGroup.groupCode}</span>
              )}
            </div>
            <CorridorRouteMap
              airportCode={selectedMapGroup?.airportCode || drv.currentAirport}
              stops={(selectedMapGroup?.stops || []).map((s) => ({
                label: s.destinationName,
                area: s.destinationArea,
                lat: s.destinationLat,
                lng: s.destinationLng,
              }))}
              liveCabPosition={
                selectedMapGroup
                  ? { lat: selectedMapGroup.currentLat, lng: selectedMapGroup.currentLng }
                  : null
              }
              heightClass="h-[300px]"
            />
          </div>

          <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
            <h2 className="text-sm font-bold text-navy-900">Earnings Breakdown (Illustrative INR)</h2>
            <div className="h-52 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={earningsChartData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#E2E8F0" />
                  <XAxis dataKey="code" tick={{ fontSize: 11, fill: '#475569' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#475569' }} />
                  <Tooltip />
                  <Bar dataKey="earnings" name="Net Payout (₹)" fill="#0B1F3A" radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        </div>
      </div>

      {/* Completed Trips Table */}
      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
        <div className="flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 text-emerald-700" />
          <h2 className="text-base font-bold text-navy-900">
            Completed Shared Transfers ({data.completedTrips.length})
          </h2>
        </div>
        {data.completedTrips.length === 0 ? (
          <p className="text-xs text-slate-500">
            Completed trips will appear here with fare, commission, and net payout records.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-xs">
              <thead className="border-b border-slate-200 text-slate-500">
                <tr>
                  <th className="py-2 pr-4 font-semibold">Pool Code</th>
                  <th className="py-2 pr-4 font-semibold">Corridor</th>
                  <th className="py-2 pr-4 font-semibold text-right">Seats</th>
                  <th className="py-2 pr-4 font-semibold text-right">Total Fare</th>
                  <th className="py-2 font-semibold text-right">Net Payout</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {data.completedTrips.map((c) => (
                  <tr key={c.id} className="hover:bg-slate-50">
                    <td className="py-2.5 pr-4 font-mono text-navy-900">{c.groupCode}</td>
                    <td className="py-2.5 pr-4 text-slate-700">{c.corridorName}</td>
                    <td className="py-2.5 pr-4 text-right font-mono tabular-nums">{c.occupiedSeats}</td>
                    <td className="py-2.5 pr-4 text-right font-mono tabular-nums">₹{c.totalFareInr}</td>
                    <td className="py-2.5 text-right font-mono tabular-nums font-semibold text-emerald-700">
                      ₹{c.driverEarningsInr}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
