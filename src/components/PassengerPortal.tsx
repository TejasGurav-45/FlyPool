import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Car,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  Loader2,
  MapPin,
  PlaneLanding,
  Route,
  Search,
  Share2,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Star,
  Users,
  XCircle,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext.tsx';
import { INDIAN_AIRPORTS, MUMBAI_CORRIDOR_PRESETS } from '../lib/airports.ts';
import type { MatchEvaluationResult, SplitMethod } from '../lib/matching.ts';
import {
  DestinationAutocomplete,
  SelectedDestination,
} from './maps/DestinationAutocomplete.tsx';
import { CorridorRouteMap } from './maps/CorridorRouteMap.tsx';

interface ScheduledFlight {
  id: number;
  flightNumber: string;
  airline: string;
  originCity: string;
  destinationAirport: string;
  terminal: string;
  scheduledArrival: string;
  estimatedBaggageMins: number;
  status: string;
}

interface SearchResponse {
  requestId: number;
  config: {
    commissionPct: number;
    maxDetourRatio: number;
    maxWaitMinutes: number;
  };
  matches: MatchEvaluationResult[];
  rejectedGroups: MatchEvaluationResult[];
  newPoolOption: {
    airportCode: string;
    terminal: string;
    flightNumber: string;
    destinationName: string;
    destinationArea: string;
    destinationLat: number;
    destinationLng: number;
    directDistanceKm: number;
    estimatedDurationMins: number;
    soloFareEstimateInr: number;
    projected3PassengerShareInr: number;
    projectedSavingsInr: number;
    estimatedPickupTime: string;
  };
}

interface BookingItem {
  id: number;
  bookingRef: string;
  rideGroupId: number;
  passengerCount: number;
  fareAmountInr: number;
  soloEstimateInr: number;
  savingsInr: number;
  commissionInr: number;
  splitMethod: string;
  status: string;
  shareToken: string;
  sosTriggered: boolean;
  createdAt: string;
  reviewed: boolean;
  group: {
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
    routeDistanceKm: number;
    routeDurationMins: number;
    status: string;
    currentLat: number;
    currentLng: number;
  };
  driver: {
    id: number;
    name: string;
    ratingAvg: number;
    verified: boolean;
    vehicleModel: string;
    registrationNumber: string;
    color: string;
  } | null;
  stops: Array<{
    id: number;
    destinationName: string;
    destinationArea: string;
    destinationLat: number;
    destinationLng: number;
    dropOrder: number;
    isSelf: boolean;
  }>;
  payment: {
    method: string;
    status: string;
    transactionRef: string;
  } | null;
}

type PassengerView = 'search' | 'results' | 'details' | 'tracking' | 'history';

export function PassengerPortal({
  onOpenPublicTracker,
}: {
  onOpenPublicTracker: (shareToken: string) => void;
}) {
  const { user, passengerProfile, apiFetch, refreshProfile } = useAuth();
  const [view, setView] = useState<PassengerView>('search');
  const [flights, setFlights] = useState<ScheduledFlight[]>([]);
  const [bookings, setBookings] = useState<BookingItem[]>([]);
  const [loadingBookings, setLoadingBookings] = useState(true);

  // Search form state (defaults to realistic Mumbai CSMIA → Thane example!)
  const [airportCode, setAirportCode] = useState('BOM');
  const [terminal, setTerminal] = useState('T2');
  const [flightNumber, setFlightNumber] = useState('6E 5032');
  const [arrivalLocal, setArrivalLocal] = useState(() => {
    const dt = new Date(Date.now() + 25 * 60_000);
    const pad = (n: number) => String(n).padStart(2, '0');
    return `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(
      dt.getHours()
    )}:${pad(dt.getMinutes())}`;
  });
  const [baggageMinutes, setBaggageMinutes] = useState(20);
  const [passengerCount, setPassengerCount] = useState(1);
  const [maxWaitMinutes, setMaxWaitMinutes] = useState(passengerProfile?.maxWaitMinutes || 40);
  const [splitPreference, setSplitPreference] = useState<SplitMethod>(
    passengerProfile?.preferredSplitMethod || 'equal'
  );
  const [destination, setDestination] = useState<SelectedDestination>({
    name: MUMBAI_CORRIDOR_PRESETS[0].address,
    area: MUMBAI_CORRIDOR_PRESETS[0].area,
    lat: MUMBAI_CORRIDOR_PRESETS[0].lat,
    lng: MUMBAI_CORRIDOR_PRESETS[0].lng,
  });

  // Search & matching results state
  const [searching, setSearching] = useState(false);
  const [searchResult, setSearchResult] = useState<SearchResponse | null>(null);
  const [selectedMatch, setSelectedMatch] = useState<MatchEvaluationResult | null>(null);
  const [checkoutSplit, setCheckoutSplit] = useState<SplitMethod>('equal');
  const [paymentMethod, setPaymentMethod] = useState('upi_demo');
  const [bookingBusy, setBookingBusy] = useState(false);

  // Tracking, SOS, Cancel, Review state
  const [activeBookingId, setActiveBookingId] = useState<number | null>(null);
  const [copiedToken, setCopiedToken] = useState(false);
  const [sosNote, setSosNote] = useState('');
  const [showSosPanel, setShowSosPanel] = useState(false);
  const [sosBusy, setSosBusy] = useState(false);
  const [cancelReason, setCancelReason] = useState('Flight rescheduled');
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [aiBrief, setAiBrief] = useState<string | null>(null);
  const [aiBusy, setAiBusy] = useState(false);

  const [bannerMsg, setBannerMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadBookings = useCallback(async () => {
    try {
      const res = await apiFetch<{ bookings: BookingItem[] }>('/api/bookings');
      setBookings(res.bookings || []);
      if (res.bookings?.length > 0 && !activeBookingId) {
        const live = res.bookings.find((b) =>
          ['confirmed', 'driver_assigned', 'in_progress'].includes(b.status)
        );
        if (live) setActiveBookingId(live.id);
      }
    } catch (err) {
      console.error('Failed to load bookings:', err);
    } finally {
      setLoadingBookings(false);
    }
  }, [apiFetch, activeBookingId]);

  useEffect(() => {
    fetch('/api/public/flights')
      .then((r) => (r.ok ? r.json() : { flights: [] }))
      .then((d) => setFlights(d.flights || []))
      .catch(() => {});
    void loadBookings();
  }, [loadBookings]);

  const handleSelectFlightPreset = (fl: ScheduledFlight) => {
    setAirportCode(fl.destinationAirport);
    setTerminal(fl.terminal);
    setFlightNumber(fl.flightNumber);
    setBaggageMinutes(fl.estimatedBaggageMins);
    const dt = new Date(fl.scheduledArrival);
    const pad = (n: number) => String(n).padStart(2, '0');
    setArrivalLocal(
      `${dt.getFullYear()}-${pad(dt.getMonth() + 1)}-${pad(dt.getDate())}T${pad(
        dt.getHours()
      )}:${pad(dt.getMinutes())}`
    );
  };

  const handleSearchMatches = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    setBannerMsg(null);
    if (!destination?.name) {
      setErrorMsg('Please select a destination using Google Maps search or Mumbai hubs.');
      return;
    }

    setSearching(true);
    setAiBrief(null);
    try {
      const res = await apiFetch<SearchResponse>('/api/rides/search-matches', {
        method: 'POST',
        body: JSON.stringify({
          airportCode,
          terminal,
          flightNumber,
          arrivalTime: new Date(arrivalLocal).toISOString(),
          baggageMinutes,
          destinationName: destination.name,
          destinationArea: destination.area,
          destinationLat: destination.lat,
          destinationLng: destination.lng,
          destinationPlaceId: destination.placeId || '',
          passengerCount,
          maxWaitMinutes,
          splitPreference,
        }),
      });
      setSearchResult(res);
      setCheckoutSplit(splitPreference);
      setView('results');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to search compatible rides.');
    } finally {
      setSearching(false);
    }
  };

  const handleFetchAiBrief = async () => {
    setAiBusy(true);
    try {
      const res = await apiFetch<{ tip: string }>('/api/ai/corridor-brief', {
        method: 'POST',
        body: JSON.stringify({
          airportCode,
          terminal,
          flightNumber,
          destinationArea: destination.area,
          baggageMinutes,
        }),
      });
      setAiBrief(res.tip);
    } catch {
      setAiBrief(
        `Allow ~${baggageMinutes} mins after landing at ${airportCode} ${terminal} before heading to the shared bay for ${destination.area}.`
      );
    } finally {
      setAiBusy(false);
    }
  };

  const handleJoinGroup = async (match: MatchEvaluationResult) => {
    setBookingBusy(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch<{ booking: { id: number; bookingRef: string } }>(
        `/api/rides/groups/${match.groupId}/join`,
        {
          method: 'POST',
          body: JSON.stringify({
            rideRequestId: searchResult?.requestId,
            flightNumber,
            destinationName: destination.name,
            destinationArea: destination.area,
            destinationLat: destination.lat,
            destinationLng: destination.lng,
            passengerCount,
            splitMethod: checkoutSplit,
            paymentMethod,
          }),
        }
      );
      await loadBookings();
      await refreshProfile();
      setActiveBookingId(res.booking.id);
      setBannerMsg(
        `Booking ${res.booking.bookingRef} confirmed! Your seat in ${match.groupCode} is locked.`
      );
      setView('tracking');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to join shared ride.');
    } finally {
      setBookingBusy(false);
    }
  };

  const handleCreateNewPool = async () => {
    setBookingBusy(true);
    setErrorMsg(null);
    try {
      const res = await apiFetch<{ booking: { id: number; bookingRef: string } }>(
        '/api/rides/groups',
        {
          method: 'POST',
          body: JSON.stringify({
            airportCode,
            terminal,
            flightNumber,
            arrivalTime: new Date(arrivalLocal).toISOString(),
            baggageMinutes,
            destinationName: destination.name,
            destinationArea: destination.area,
            destinationLat: destination.lat,
            destinationLng: destination.lng,
            passengerCount,
            splitMethod: checkoutSplit,
            vehicleTier: 'sedan',
            paymentMethod,
          }),
        }
      );
      await loadBookings();
      await refreshProfile();
      setActiveBookingId(res.booking.id);
      setBannerMsg(
        `New shared pool created (${res.booking.bookingRef}). Co-passengers from your arrival wave can now join and lower your fare automatically.`
      );
      setView('tracking');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to create new shared pool.');
    } finally {
      setBookingBusy(false);
    }
  };

  const handleCancelBooking = async (bookingId: number) => {
    try {
      await apiFetch(`/api/bookings/${bookingId}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason: cancelReason }),
      });
      await loadBookings();
      setBannerMsg('Booking cancelled. Simulated payment has been marked refunded.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Cancellation failed.');
    }
  };

  const handleSimulateCabStep = async (bookingId: number) => {
    try {
      await apiFetch(`/api/bookings/${bookingId}/simulate-step`, { method: 'POST' });
      await loadBookings();
      setBannerMsg('Live trip stage updated on corridor map.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not update live step.');
    }
  };

  const handleTriggerSos = async (bookingId: number) => {
    setSosBusy(true);
    try {
      const res = await apiFetch<{ notifiedContactsCount: number }>(
        `/api/bookings/${bookingId}/sos`,
        {
          method: 'POST',
          body: JSON.stringify({
            note: sosNote || 'Passenger triggered Emergency SOS from active airport ride.',
          }),
        }
      );
      setShowSosPanel(false);
      setSosNote('');
      await loadBookings();
      setBannerMsg(
        `Emergency SOS logged to FLYPOOL Safety Desk (Simulated). ${res.notifiedContactsCount} emergency contact(s) queued.`
      );
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'SOS dispatch failed.');
    } finally {
      setSosBusy(false);
    }
  };

  const handleSubmitReview = async (bookingId: number) => {
    try {
      await apiFetch(`/api/bookings/${bookingId}/review`, {
        method: 'POST',
        body: JSON.stringify({
          rating: reviewRating,
          punctualityRating: reviewRating,
          safetyRating: reviewRating,
          comment: reviewComment,
        }),
      });
      setReviewComment('');
      await loadBookings();
      setBannerMsg('Thank you! Your rating and feedback have been recorded.');
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Unable to submit review.');
    }
  };

  const handleCopyShareLink = (shareToken: string) => {
    const url = `${window.location.origin}/?track=${shareToken}`;
    void navigator.clipboard?.writeText(url);
    setCopiedToken(true);
    window.setTimeout(() => setCopiedToken(false), 2500);
  };

  const activeBooking =
    bookings.find((b) => b.id === activeBookingId) ||
    bookings.find((b) => ['confirmed', 'driver_assigned', 'in_progress'].includes(b.status)) ||
    bookings[0] ||
    null;

  const selectedAirport = INDIAN_AIRPORTS.find((a) => a.code === airportCode) || INDIAN_AIRPORTS[0];

  return (
    <div className="space-y-6">
      {/* Sub-navigation tabs */}
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
        <div>
          <h1 className="text-2xl font-bold text-navy-900">
            Passenger Airport Pooling
          </h1>
          <p className="text-xs text-slate-500 mt-0.5">
            {user?.fullName} ·{' '}
            <span className={user?.verificationStatus === 'verified' ? 'text-emerald-700 font-semibold' : 'text-amber-700'}>
              {user?.verificationStatus === 'verified' ? 'Verified Traveller' : 'ID Unverified (Demo)'}
            </span>{' '}
            · Saved ₹{(passengerProfile?.totalSavedInr || 0).toLocaleString('en-IN')} across{' '}
            {passengerProfile?.totalTrips || 0} trips
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg border border-slate-200">
          {(
            [
              { id: 'search', label: 'Find Ride' },
              { id: 'results', label: `Matches${searchResult ? ` (${searchResult.matches.length})` : ''}` },
              { id: 'tracking', label: 'Live Tracking' },
              { id: 'history', label: `History (${bookings.length})` },
            ] as Array<{ id: PassengerView; label: string }>
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setView(tab.id)}
              className={`px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                view === tab.id || (view === 'details' && tab.id === 'results')
                  ? 'bg-white text-navy-900 shadow-xs'
                  : 'text-slate-600 hover:text-navy-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {bannerMsg && (
        <div className="p-3.5 rounded-lg bg-emerald-50 border border-emerald-200 text-sm text-emerald-800 flex items-center justify-between gap-3">
          <span>{bannerMsg}</span>
          <button
            type="button"
            onClick={() => setBannerMsg(null)}
            className="text-xs font-semibold underline cursor-pointer"
          >
            Dismiss
          </button>
        </div>
      )}

      {errorMsg && (
        <div className="p-3.5 rounded-lg bg-red-50 border border-red-200 text-sm text-red-700">
          {errorMsg}
        </div>
      )}

      {/* VIEW 1: SEARCH FLIGHT & DESTINATION */}
      {view === 'search' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <form
            onSubmit={handleSearchMatches}
            className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5"
          >
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div className="flex items-center gap-2">
                <PlaneLanding className="w-4 h-4 text-sky-600" />
                <h2 className="text-base font-bold text-navy-900">
                  Enter Flight Arrival & Destination
                </h2>
              </div>
              <span className="text-xs text-slate-500">Smart Corridor Matching</span>
            </div>

            {/* Quick Flight Selector from PostgreSQL */}
            {flights.length > 0 && (
              <div className="space-y-1.5">
                <p className="text-xs font-semibold text-slate-600">
                  Active Demo Arrivals (Click to auto-fill):
                </p>
                <div className="flex flex-wrap gap-2">
                  {flights.slice(0, 5).map((fl) => (
                    <button
                      key={fl.id}
                      type="button"
                      onClick={() => handleSelectFlightPreset(fl)}
                      className={`px-2.5 py-1.5 text-xs rounded-lg border transition-colors cursor-pointer ${
                        flightNumber === fl.flightNumber
                          ? 'bg-navy-900 text-white border-navy-900'
                          : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-sky-500'
                      }`}
                    >
                      <span className="font-mono font-semibold">{fl.flightNumber}</span>{' '}
                      <span className="opacity-80">
                        · {fl.originCity.split(' ')[0]} → {fl.destinationAirport} {fl.terminal}
                      </span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Arrival Airport
                </label>
                <select
                  value={airportCode}
                  onChange={(e) => {
                    const code = e.target.value;
                    setAirportCode(code);
                    const info = INDIAN_AIRPORTS.find((a) => a.code === code);
                    if (info) setTerminal(info.terminals[0]);
                  }}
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
                  Terminal
                </label>
                <select
                  value={terminal}
                  onChange={(e) => setTerminal(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  {selectedAirport.terminals.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Flight Number
                </label>
                <input
                  type="text"
                  value={flightNumber}
                  onChange={(e) => setFlightNumber(e.target.value.toUpperCase())}
                  placeholder="6E 5032"
                  required
                  className="w-full px-3 py-2 text-sm font-mono uppercase border border-slate-300 rounded-lg"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Arrival Date & Time
                </label>
                <input
                  type="datetime-local"
                  value={arrivalLocal}
                  onChange={(e) => setArrivalLocal(e.target.value)}
                  required
                  className="w-full px-3 py-2 text-sm font-mono border border-slate-300 rounded-lg"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Baggage Wait (mins)
                </label>
                <select
                  value={baggageMinutes}
                  onChange={(e) => setBaggageMinutes(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value={10}>10 mins (Cabin bag only)</option>
                  <option value={20}>20 mins (Standard check-in)</option>
                  <option value={30}>30 mins (International / Peak)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Passengers (Seats)
                </label>
                <select
                  value={passengerCount}
                  onChange={(e) => setPassengerCount(Number(e.target.value))}
                  className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
                >
                  <option value={1}>1 Passenger</option>
                  <option value={2}>2 Passengers</option>
                  <option value={3}>3 Passengers</option>
                </select>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Destination (Google Maps Autocomplete)
              </label>
              <DestinationAutocomplete
                airportCode={airportCode}
                value={destination}
                onSelect={setDestination}
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
              <div>
                <div className="flex justify-between text-xs font-semibold text-slate-700 mb-1">
                  <span>Max Acceptable Wait</span>
                  <span className="font-mono tabular-nums text-navy-900">{maxWaitMinutes} mins</span>
                </div>
                <input
                  type="range"
                  min={15}
                  max={60}
                  step={5}
                  value={maxWaitMinutes}
                  onChange={(e) => setMaxWaitMinutes(Number(e.target.value))}
                  className="w-full accent-sky-600"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                  Preferred Fare Split
                </label>
                <div className="flex p-0.5 bg-slate-100 rounded-lg border border-slate-200">
                  <button
                    type="button"
                    onClick={() => setSplitPreference('equal')}
                    className={`flex-1 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                      splitPreference === 'equal' ? 'bg-white text-navy-900 shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    Equal Split
                  </button>
                  <button
                    type="button"
                    onClick={() => setSplitPreference('distance')}
                    className={`flex-1 py-1.5 text-xs font-semibold rounded-md cursor-pointer ${
                      splitPreference === 'distance' ? 'bg-white text-navy-900 shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    Distance-Based
                  </button>
                </div>
              </div>
            </div>

            <button
              type="submit"
              disabled={searching}
              className="w-full py-3 px-5 rounded-lg bg-sky-600 hover:bg-sky-700 disabled:opacity-60 text-white text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer"
            >
              {searching ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Running Flight & Route Overlap Engine...</span>
                </>
              ) : (
                <>
                  <Search className="w-4 h-4" />
                  <span>Find Compatible Co-Passengers</span>
                </>
              )}
            </button>
          </form>

          {/* Live Map Preview */}
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-5 space-y-4">
            <div>
              <h2 className="text-sm font-bold text-navy-900">Corridor Route Preview</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                {selectedAirport.shortName} {terminal} → {destination.area}
              </p>
            </div>
            <CorridorRouteMap
              airportCode={airportCode}
              stops={[
                {
                  label: destination.name,
                  area: destination.area,
                  lat: destination.lat,
                  lng: destination.lng,
                  isNewPassenger: true,
                },
              ]}
              heightClass="h-[340px]"
            />
            <div className="text-xs text-slate-600 space-y-1.5 pt-1">
              <p className="font-semibold text-navy-900">How matching scores your route:</p>
              <p>
                1. Same arrival airport & synchronized flight/baggage pickup window.
              </p>
              <p>
                2. Directional bearing alignment (never mixes Thane NE with Bandra SW).
              </p>
              <p>
                3. Multi-stop road overlap and strict detour ratio ceiling.
              </p>
            </div>
          </div>
        </div>
      )}

      {/* VIEW 2: PASSENGER MATCHING RESULTS */}
      {view === 'results' && (
        <div className="space-y-6">
          {!searchResult ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
              <p className="text-sm font-semibold text-navy-900">
                Enter your flight number and destination first to discover co-passengers.
              </p>
              <button
                type="button"
                onClick={() => setView('search')}
                className="px-4 py-2 text-xs font-semibold text-white bg-navy-900 rounded-lg cursor-pointer"
              >
                Go to Flight Search
              </button>
            </div>
          ) : (
            <>
              <div className="bg-navy-950 text-white rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="text-xs font-mono text-sky-400">
                    MATCH RESULTS · {flightNumber} · {airportCode} {terminal} → {destination.area.toUpperCase()}
                  </p>
                  <h2 className="text-lg font-bold mt-1">
                    {searchResult.matches.length > 0
                      ? `${searchResult.matches.length} Compatible Shared Cab Pool(s) Found`
                      : 'No existing pool matches your exact corridor — start a new pool below'}
                  </h2>
                </div>
                <div className="flex items-center gap-2.5">
                  <button
                    type="button"
                    onClick={() => void handleFetchAiBrief()}
                    disabled={aiBusy}
                    className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-semibold text-sky-300 bg-white/10 hover:bg-white/15 rounded-lg transition-colors cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{aiBusy ? 'Generating Tip...' : 'AI Arrival & Corridor Tip'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setView('search')}
                    className="px-3.5 py-2 text-xs font-semibold bg-white text-navy-900 rounded-lg cursor-pointer"
                  >
                    Modify Search
                  </button>
                </div>
              </div>

              {aiBrief && (
                <div className="p-4 rounded-xl bg-sky-50 border border-sky-200 text-xs text-navy-900 leading-relaxed">
                  <strong className="font-semibold text-sky-800">Corridor Pickup Advisory: </strong>
                  {aiBrief}
                </div>
              )}

              {/* Compatible Matches Grid */}
              <div className="space-y-4">
                {searchResult.matches.map((match) => (
                  <div
                    key={match.groupId}
                    className="bg-white border border-slate-200 rounded-xl p-6 hover:border-sky-500 transition-colors"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-4 pb-4 border-b border-slate-100">
                      <div className="space-y-1">
                        <div className="flex flex-wrap items-center gap-2 text-xs font-mono text-slate-500">
                          <span className="font-semibold text-sky-700">{match.groupCode}</span>
                          <span>·</span>
                          <span>Match Score {match.compatibilityScore}/100</span>
                          <span>·</span>
                          <span>{match.routeOverlapPct}% Route Overlap</span>
                          {match.sameFlight && (
                            <>
                              <span>·</span>
                              <span className="text-emerald-700 font-semibold">Same Flight</span>
                            </>
                          )}
                        </div>
                        <h3 className="text-lg font-bold text-navy-900">{match.corridorName}</h3>
                        <p className="text-xs text-slate-600">
                          Pickup: {match.pickupZone} · Est.{' '}
                          {new Date(match.estimatedPickupTime).toLocaleTimeString('en-IN', {
                            hour: '2-digit',
                            minute: '2-digit',
                          })}{' '}
                          ({match.estimatedWaitMins} min sync · +{match.extraTravelMins} min shared detour)
                        </p>
                      </div>

                      <div className="text-right">
                        <p className="text-[11px] text-slate-500">Illustrative Share ({checkoutSplit})</p>
                        <p className="text-2xl font-extrabold font-mono tabular-nums text-navy-900">
                          ₹
                          {(checkoutSplit === 'distance'
                            ? match.distanceSplitFareInr
                            : match.equalSplitFareInr
                          ).toLocaleString('en-IN')}
                        </p>
                        <p className="text-xs font-mono tabular-nums text-emerald-700 font-semibold">
                          Saves ₹{match.estimatedSavingsInr} ({match.savingsPct}%) vs ₹
                          {match.soloFareEstimateInr} solo
                        </p>
                      </div>
                    </div>

                    <div className="grid grid-cols-1 md:grid-cols-12 gap-5 py-4">
                      <div className="md:col-span-5 space-y-2">
                        <p className="text-xs font-semibold text-slate-700">
                          Matched Co-Passengers ({match.currentPassengersCount}/{match.maxSeats} seats filled)
                        </p>
                        <ul className="space-y-1.5">
                          {match.coPassengers.map((pax, idx) => (
                            <li
                              key={`${pax.displayName}-${idx}`}
                              className="text-xs text-slate-700 flex items-center justify-between bg-slate-50 px-3 py-1.5 rounded-md"
                            >
                              <span className="font-medium text-navy-900">
                                {pax.displayName}{' '}
                                {pax.verified && (
                                  <span className="text-emerald-700 font-normal">· Verified</span>
                                )}
                              </span>
                              <span className="font-mono text-slate-500">
                                {pax.flightNumber} → {pax.destinationArea}
                              </span>
                            </li>
                          ))}
                        </ul>
                      </div>

                      <div className="md:col-span-4 space-y-2">
                        <p className="text-xs font-semibold text-slate-700">
                          Ordered Shared Route Overview
                        </p>
                        <ol className="space-y-1 text-xs text-slate-600">
                          <li className="font-mono text-navy-900">
                            0. {airportCode} {match.terminal} Arrivals Bay
                          </li>
                          {match.orderedStops.map((stop, idx) => (
                            <li
                              key={`${stop.area}-${idx}`}
                              className={stop.isNewPassenger ? 'font-semibold text-sky-700' : ''}
                            >
                              {idx + 1}. {stop.area} ({stop.distanceFromAirportKm} km)
                              {stop.isNewPassenger ? ' · Your Drop' : ''}
                            </li>
                          ))}
                        </ol>
                      </div>

                      <div className="md:col-span-3 flex flex-col justify-between items-end gap-3">
                        <div className="text-right text-xs text-slate-500 space-y-0.5">
                          <p>
                            Total Cab Fare:{' '}
                            <strong className="font-mono text-navy-900">₹{match.totalGroupFareInr}</strong>
                          </p>
                          <p>
                            {match.driverSummary.assigned
                              ? `${match.driverSummary.vehicleModel} assigned`
                              : 'Driver dispatched on lock'}
                          </p>
                          <p className="text-[11px]">
                            Equal ₹{match.equalSplitFareInr} · Distance ₹{match.distanceSplitFareInr}
                          </p>
                        </div>

                        <button
                          type="button"
                          onClick={() => {
                            setSelectedMatch(match);
                            setView('details');
                          }}
                          className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-4 py-2.5 text-xs font-semibold text-white bg-navy-900 hover:bg-navy-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                        >
                          <span>Inspect Route & Join</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>

              {/* Start New Pool Option */}
              <div className="bg-slate-50 border border-slate-200 rounded-xl p-6 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <p className="text-xs font-mono text-sky-700 font-semibold">CREATE NEW SHARED CAB POOL</p>
                  <h3 className="text-base font-bold text-navy-900 mt-0.5">
                    Start a fresh {flightNumber} pool to {destination.area}
                  </h3>
                  <p className="text-xs text-slate-600 mt-1">
                    Illustrative solo cap ₹{searchResult.newPoolOption.soloFareEstimateInr} · Drops to ~₹
                    {searchResult.newPoolOption.projected3PassengerShareInr} as 2 co-passengers join (save ~₹
                    {searchResult.newPoolOption.projectedSavingsInr}).
                  </p>
                </div>
                <button
                  type="button"
                  disabled={bookingBusy}
                  onClick={() => void handleCreateNewPool()}
                  className="px-4 py-2.5 text-xs font-semibold text-navy-900 bg-white border border-slate-300 hover:border-navy-900 rounded-lg whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {bookingBusy ? 'Creating Pool...' : 'Start New Shared Pool'}
                </button>
              </div>

              {/* Transparent Matching Explanation for Rejected Corridors */}
              {searchResult.rejectedGroups.length > 0 && (
                <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-2">
                  <p className="text-xs font-semibold text-slate-700">
                    Filtered Out by Route-Overlap Engine ({searchResult.rejectedGroups.length} incompatible corridors):
                  </p>
                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    {searchResult.rejectedGroups.map((rej) => (
                      <div key={rej.groupId} className="text-xs bg-slate-50 border border-slate-200 rounded-lg p-3">
                        <p className="font-semibold text-navy-900">{rej.corridorName}</p>
                        <p className="text-red-700 mt-1">{rej.rejectionReason}</p>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* VIEW 3: SHARED RIDE DETAILS & TRANSPARENT FARE BREAKDOWN */}
      {view === 'details' && selectedMatch && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div className="flex items-center justify-between border-b border-slate-100 pb-3">
              <div>
                <p className="text-xs font-mono text-sky-600 font-semibold">
                  SHARED RIDE DETAILS · {selectedMatch.groupCode}
                </p>
                <h2 className="text-xl font-bold text-navy-900 mt-0.5">
                  {selectedMatch.corridorName}
                </h2>
              </div>
              <button
                type="button"
                onClick={() => setView('results')}
                className="text-xs font-semibold text-slate-600 hover:text-navy-900 cursor-pointer"
              >
                Back to Matches
              </button>
            </div>

            <CorridorRouteMap
              airportCode={airportCode}
              stops={selectedMatch.orderedStops.map((s) => ({
                label: s.label,
                area: s.area,
                lat: s.lat,
                lng: s.lng,
                isNewPassenger: s.isNewPassenger,
              }))}
              heightClass="h-[340px]"
            />

            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-2 text-xs">
              <div>
                <p className="text-slate-500">Route Distance</p>
                <p className="font-mono font-bold text-navy-900 mt-0.5">
                  {selectedMatch.totalRouteDistanceKm} km
                </p>
              </div>
              <div>
                <p className="text-slate-500">Est. Duration</p>
                <p className="font-mono font-bold text-navy-900 mt-0.5">
                  ~{selectedMatch.totalRouteDurationMins} mins
                </p>
              </div>
              <div>
                <p className="text-slate-500">Route Overlap</p>
                <p className="font-mono font-bold text-emerald-700 mt-0.5">
                  {selectedMatch.routeOverlapPct}%
                </p>
              </div>
              <div>
                <p className="text-slate-500">Extra Detour</p>
                <p className="font-mono font-bold text-navy-900 mt-0.5">
                  +{selectedMatch.extraTravelMins} mins
                </p>
              </div>
            </div>

            <div className="pt-3 border-t border-slate-100 space-y-2">
              <p className="text-xs font-semibold text-navy-900">Why this pool matches your flight:</p>
              <ul className="space-y-1 text-xs text-slate-600">
                {selectedMatch.matchReasons.map((reason) => (
                  <li key={reason} className="flex items-center gap-2">
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span>{reason}</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {/* Fare Breakdown & Booking Confirmation Panel */}
          <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
            <div>
              <p className="text-xs font-mono text-slate-500">TRANSPARENT FARE BREAKDOWN</p>
              <h3 className="text-lg font-bold text-navy-900 mt-0.5">
                Confirm Your Shared Seat
              </h3>
              <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-2.5 py-1.5 mt-2">
                Illustrative demo estimate — payment processing is simulated for MVP testing.
              </p>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Select Fare-Splitting Method
              </label>
              <div className="flex p-1 bg-slate-100 rounded-lg border border-slate-200">
                <button
                  type="button"
                  onClick={() => setCheckoutSplit('equal')}
                  className={`flex-1 py-2 text-xs font-semibold rounded-md cursor-pointer ${
                    checkoutSplit === 'equal' ? 'bg-white text-navy-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Equal (₹{selectedMatch.equalSplitFareInr})
                </button>
                <button
                  type="button"
                  onClick={() => setCheckoutSplit('distance')}
                  className={`flex-1 py-2 text-xs font-semibold rounded-md cursor-pointer ${
                    checkoutSplit === 'distance' ? 'bg-white text-navy-900 shadow-xs' : 'text-slate-600'
                  }`}
                >
                  Distance (₹{selectedMatch.distanceSplitFareInr})
                </button>
              </div>
            </div>

            <div className="space-y-2.5 text-sm border-y border-slate-200 py-4">
              <div className="flex justify-between">
                <span className="text-slate-600">Total Shared Cab Fare</span>
                <span className="font-mono tabular-nums font-semibold text-navy-900">
                  ₹{selectedMatch.totalGroupFareInr}
                </span>
              </div>
              <div className="flex justify-between text-xs text-slate-500">
                <span>Platform Commission ({searchResult?.config.commissionPct || 12}%)</span>
                <span className="font-mono tabular-nums">₹{selectedMatch.platformCommissionInr}</span>
              </div>
              <div className="flex justify-between text-xs text-slate-500">
                <span>Driver Partner Earnings</span>
                <span className="font-mono tabular-nums">₹{selectedMatch.driverEarningsInr}</span>
              </div>
              <div className="flex justify-between pt-2 border-t border-slate-100">
                <span className="font-bold text-navy-900">Your Individual Fare ({passengerCount} seat)</span>
                <span className="text-lg font-extrabold font-mono tabular-nums text-sky-700">
                  ₹
                  {checkoutSplit === 'distance'
                    ? selectedMatch.distanceSplitFareInr
                    : selectedMatch.equalSplitFareInr}
                </span>
              </div>
              <div className="flex justify-between text-xs text-emerald-700 font-semibold">
                <span>Estimated Savings vs Solo Airport Cab</span>
                <span className="font-mono tabular-nums">
                  ₹
                  {Math.max(
                    0,
                    selectedMatch.soloFareEstimateInr -
                      (checkoutSplit === 'distance'
                        ? selectedMatch.distanceSplitFareInr
                        : selectedMatch.equalSplitFareInr)
                  )}
                </span>
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 mb-1.5">
                Simulated Payment Mode
              </label>
              <select
                value={paymentMethod}
                onChange={(e) => setPaymentMethod(e.target.value)}
                className="w-full px-3 py-2 text-sm border border-slate-300 rounded-lg bg-white"
              >
                <option value="upi_demo">UPI AutoPay (Simulated Demo)</option>
                <option value="card_demo">Corporate / Debit Card (Simulated Demo)</option>
                <option value="wallet_demo">FLYPOOL Wallet (Simulated Demo)</option>
              </select>
            </div>

            <button
              type="button"
              disabled={bookingBusy}
              onClick={() => void handleJoinGroup(selectedMatch)}
              className="w-full py-3 px-4 rounded-lg bg-navy-900 hover:bg-navy-800 disabled:opacity-60 text-white text-sm font-semibold transition-colors cursor-pointer"
            >
              {bookingBusy ? 'Confirming Shared Booking...' : 'Confirm & Join Shared Ride'}
            </button>

            <p className="text-[11px] text-slate-500 leading-relaxed">
              Free cancellation up to 20 minutes before scheduled terminal pickup bay departure.
            </p>
          </div>
        </div>
      )}

      {/* VIEW 4: BOOKING CONFIRMATION & LIVE RIDE TRACKING */}
      {view === 'tracking' && (
        <div className="space-y-6">
          {loadingBookings ? (
            <div className="h-64 bg-slate-100 rounded-xl animate-pulse" />
          ) : !activeBooking ? (
            <div className="bg-white border border-slate-200 rounded-xl p-10 text-center space-y-3">
              <p className="text-sm font-semibold text-navy-900">
                You don&apos;t have an active shared airport booking yet.
              </p>
              <button
                type="button"
                onClick={() => setView('search')}
                className="px-4 py-2 text-xs font-semibold text-white bg-sky-600 rounded-lg cursor-pointer"
              >
                Search Flight Matches
              </button>
            </div>
          ) : (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-5">
                <div className="flex flex-wrap items-start justify-between gap-4 border-b border-slate-100 pb-4">
                  <div>
                    <p className="text-xs font-mono text-sky-600 font-semibold">
                      BOOKING {activeBooking.bookingRef} · POOL {activeBooking.group.groupCode}
                    </p>
                    <h2 className="text-xl font-bold text-navy-900 mt-0.5">
                      {activeBooking.group.corridorName}
                    </h2>
                    <p className="text-xs text-slate-500 mt-1">
                      {activeBooking.group.pickupZone} · Flight {activeBooking.group.flightNumbers}
                    </p>
                  </div>
                  <div className="text-right">
                    <p className="text-xs text-slate-500">Live Ride Status</p>
                    <p className="text-sm font-bold text-navy-900 capitalize mt-0.5">
                      {activeBooking.group.status.replace('_', ' ')}
                    </p>
                  </div>
                </div>

                {/* Progress Stepper */}
                <div className="grid grid-cols-4 gap-2 text-center text-[11px]">
                  {[
                    { key: 'forming', label: '1. Pool Locked' },
                    { key: 'driver_assigned', label: '2. Cab Assigned' },
                    { key: 'in_progress', label: '3. En Route' },
                    { key: 'completed', label: '4. Dropped' },
                  ].map((step, idx) => {
                    const order = ['forming', 'driver_assigned', 'driver_arriving', 'in_progress', 'completed'];
                    const curIdx = order.indexOf(activeBooking.group.status);
                    const reached =
                      (idx === 0 && curIdx >= 0) ||
                      (idx === 1 && curIdx >= 1) ||
                      (idx === 2 && curIdx >= 3) ||
                      (idx === 3 && curIdx >= 4);
                    return (
                      <div
                        key={step.key}
                        className={`py-2 px-1 rounded-md border font-semibold ${
                          reached
                            ? 'bg-navy-900 text-white border-navy-900'
                            : 'bg-slate-50 text-slate-400 border-slate-200'
                        }`}
                      >
                        {step.label}
                      </div>
                    );
                  })}
                </div>

                <CorridorRouteMap
                  airportCode={activeBooking.group.airportCode}
                  stops={activeBooking.stops.map((s) => ({
                    label: s.destinationName,
                    area: s.destinationArea,
                    lat: s.destinationLat,
                    lng: s.destinationLng,
                    isNewPassenger: s.isSelf,
                  }))}
                  liveCabPosition={{
                    lat: activeBooking.group.currentLat,
                    lng: activeBooking.group.currentLng,
                  }}
                  heightClass="h-[340px]"
                />

                {activeBooking.status !== 'completed' && activeBooking.status !== 'cancelled' && (
                  <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                    <button
                      type="button"
                      onClick={() => void handleSimulateCabStep(activeBooking.id)}
                      className="px-4 py-2 text-xs font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-lg cursor-pointer"
                    >
                      Simulate Next Live Cab Movement
                    </button>
                    <p className="text-xs text-slate-500">
                      Demo simulation advances cab telemetry along the Mumbai corridor.
                    </p>
                  </div>
                )}
              </div>

              {/* Right Column: Driver Details, Trip Sharing, SOS, Cancel, Review */}
              <div className="lg:col-span-5 space-y-5">
                {/* Driver & Payment Summary */}
                <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <h3 className="text-sm font-bold text-navy-900">Driver & Cab Details</h3>
                    <span className="text-xs font-mono text-emerald-700 font-semibold">
                      Paid ₹{activeBooking.fareAmountInr} (Saved ₹{activeBooking.savingsInr})
                    </span>
                  </div>

                  {activeBooking.driver ? (
                    <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 space-y-1">
                      <div className="flex items-center justify-between">
                        <p className="text-sm font-bold text-navy-900">
                          {activeBooking.driver.name}
                        </p>
                        <span className="text-xs font-mono text-slate-700">
                          {activeBooking.driver.ratingAvg.toFixed(2)}★
                        </span>
                      </div>
                      <p className="text-xs text-slate-600">
                        {activeBooking.driver.vehicleModel} ({activeBooking.driver.color})
                      </p>
                      <p className="text-xs font-mono font-semibold text-navy-900">
                        {activeBooking.driver.registrationNumber} ·{' '}
                        {activeBooking.driver.verified ? 'Verified Partner' : 'Verification Pending'}
                      </p>
                    </div>
                  ) : (
                    <div className="p-3.5 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-600">
                      Matching verified airport driver partner near {activeBooking.group.pickupZone}. Switch to the Driver Dashboard to accept this pool immediately!
                    </div>
                  )}

                  {/* Share Trip with Trusted Contacts */}
                  <div className="pt-3 border-t border-slate-100 space-y-2">
                    <p className="text-xs font-semibold text-navy-900">
                      Share Live Trip with Trusted Contacts
                    </p>
                    <p className="text-[11px] text-slate-500">
                      Generates a privacy-safe tracking link without exposing phone numbers or co-passenger identities.
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => handleCopyShareLink(activeBooking.shareToken)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-navy-900 bg-slate-100 hover:bg-slate-200 rounded-lg cursor-pointer"
                      >
                        <Copy className="w-3.5 h-3.5" />
                        <span>{copiedToken ? 'Link Copied!' : 'Copy Share Link'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => onOpenPublicTracker(activeBooking.shareToken)}
                        className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-semibold text-sky-700 bg-sky-50 hover:bg-sky-100 rounded-lg cursor-pointer"
                      >
                        <ExternalLink className="w-3.5 h-3.5" />
                        <span>Open Public View</span>
                      </button>
                    </div>
                  </div>
                </div>

                {/* Emergency SOS Interface */}
                <div className="bg-white border border-red-200 rounded-xl p-5 space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2 text-red-700 font-bold text-sm">
                      <ShieldAlert className="w-4 h-4" />
                      <span>Emergency SOS Assistance</span>
                    </div>
                    {activeBooking.sosTriggered && (
                      <span className="text-xs font-semibold text-red-700">SOS Active</span>
                    )}
                  </div>
                  <p className="text-xs text-slate-600">
                    Immediately alerts the FLYPOOL Safety Desk and shares your cab registration and corridor position with your emergency contacts.
                  </p>
                  {!showSosPanel ? (
                    <button
                      type="button"
                      onClick={() => setShowSosPanel(true)}
                      className="w-full py-2.5 text-xs font-bold text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer"
                    >
                      Trigger Emergency SOS Alert
                    </button>
                  ) : (
                    <div className="space-y-2.5 pt-1">
                      <textarea
                        value={sosNote}
                        onChange={(e) => setSosNote(e.target.value)}
                        rows={2}
                        placeholder="Optional details (e.g. route deviation, unsafe driving)..."
                        className="w-full px-3 py-2 text-xs border border-red-300 rounded-lg"
                      />
                      <div className="flex gap-2">
                        <button
                          type="button"
                          disabled={sosBusy}
                          onClick={() => void handleTriggerSos(activeBooking.id)}
                          className="flex-1 py-2 text-xs font-bold text-white bg-red-600 hover:bg-red-700 rounded-lg cursor-pointer"
                        >
                          {sosBusy ? 'Dispatching...' : 'Confirm SOS Alert'}
                        </button>
                        <button
                          type="button"
                          onClick={() => setShowSosPanel(false)}
                          className="px-3 py-2 text-xs font-semibold text-slate-600 bg-slate-100 rounded-lg cursor-pointer"
                        >
                          Cancel
                        </button>
                      </div>
                    </div>
                  )}
                </div>

                {/* Review or Cancel Card */}
                {activeBooking.status === 'completed' && !activeBooking.reviewed ? (
                  <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                    <h3 className="text-sm font-bold text-navy-900">Rate Your Shared Ride</h3>
                    <div className="flex items-center gap-1.5">
                      {[1, 2, 3, 4, 5].map((n) => (
                        <button
                          key={n}
                          type="button"
                          onClick={() => setReviewRating(n)}
                          className="p-1 cursor-pointer"
                          aria-label={`Rate ${n} stars`}
                        >
                          <Star
                            className={`w-5 h-5 ${
                              n <= reviewRating ? 'text-amber-500 fill-amber-500' : 'text-slate-300'
                            }`}
                          />
                        </button>
                      ))}
                      <span className="text-xs font-mono text-slate-600 ml-2">{reviewRating}/5</span>
                    </div>
                    <textarea
                      value={reviewComment}
                      onChange={(e) => setReviewComment(e.target.value)}
                      rows={2}
                      placeholder="How was the airport pickup coordination and co-passenger experience?"
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                    />
                    <button
                      type="button"
                      onClick={() => void handleSubmitReview(activeBooking.id)}
                      className="w-full py-2 text-xs font-semibold text-white bg-navy-900 hover:bg-navy-800 rounded-lg cursor-pointer"
                    >
                      Submit Rating & Feedback
                    </button>
                  </div>
                ) : !['completed', 'cancelled'].includes(activeBooking.status) ? (
                  <div className="bg-white border border-slate-200 rounded-xl p-5 space-y-3">
                    <h3 className="text-sm font-bold text-navy-900">Cancellation Policy</h3>
                    <p className="text-xs text-slate-500">
                      Cancel free up to 20 mins before pickup bay departure. Remaining co-passengers are notified automatically.
                    </p>
                    <input
                      type="text"
                      value={cancelReason}
                      onChange={(e) => setCancelReason(e.target.value)}
                      className="w-full px-3 py-2 text-xs border border-slate-300 rounded-lg"
                      placeholder="Reason for cancellation"
                    />
                    <button
                      type="button"
                      onClick={() => void handleCancelBooking(activeBooking.id)}
                      className="w-full py-2 text-xs font-semibold text-red-700 bg-red-50 hover:bg-red-100 border border-red-200 rounded-lg cursor-pointer"
                    >
                      Cancel Booking
                    </button>
                  </div>
                ) : null}
              </div>
            </div>
          )}
        </div>
      )}

      {/* VIEW 5: BOOKING HISTORY */}
      {view === 'history' && (
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
          <h2 className="text-base font-bold text-navy-900">Booking History</h2>
          {bookings.length === 0 ? (
            <p className="text-sm text-slate-500">
              No bookings yet. Search your flight arrival to join or start your first shared airport ride.
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-slate-200 text-slate-500">
                  <tr>
                    <th className="py-2.5 pr-4 font-semibold">Ref</th>
                    <th className="py-2.5 pr-4 font-semibold">Corridor & Flight</th>
                    <th className="py-2.5 pr-4 font-semibold">Split</th>
                    <th className="py-2.5 pr-4 font-semibold text-right">Paid</th>
                    <th className="py-2.5 pr-4 font-semibold text-right">Saved</th>
                    <th className="py-2.5 pr-4 font-semibold">Status</th>
                    <th className="py-2.5 font-semibold text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {bookings.map((b) => (
                    <tr key={b.id} className="hover:bg-slate-50">
                      <td className="py-3 pr-4 font-mono font-semibold text-navy-900">
                        {b.bookingRef}
                      </td>
                      <td className="py-3 pr-4">
                        <p className="font-semibold text-navy-900">{b.group.corridorName}</p>
                        <p className="text-slate-500 font-mono">
                          {b.group.airportCode} {b.group.terminal} · {b.group.flightNumbers}
                        </p>
                      </td>
                      <td className="py-3 pr-4 capitalize text-slate-600">{b.splitMethod}</td>
                      <td className="py-3 pr-4 text-right font-mono tabular-nums font-semibold text-navy-900">
                        ₹{b.fareAmountInr}
                      </td>
                      <td className="py-3 pr-4 text-right font-mono tabular-nums text-emerald-700">
                        ₹{b.savingsInr}
                      </td>
                      <td className="py-3 pr-4 capitalize font-medium text-slate-700">
                        {b.status.replace('_', ' ')}
                      </td>
                      <td className="py-3 text-right">
                        <button
                          type="button"
                          onClick={() => {
                            setActiveBookingId(b.id);
                            setView('tracking');
                          }}
                          className="text-sky-700 font-semibold hover:underline cursor-pointer"
                        >
                          Open
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
