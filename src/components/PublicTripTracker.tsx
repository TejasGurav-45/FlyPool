import React, { useEffect, useState } from 'react';
import { AlertTriangle, ArrowLeft, Car, ShieldCheck } from 'lucide-react';
import { BrandLogo } from './BrandLogo.tsx';
import { CorridorRouteMap } from './maps/CorridorRouteMap.tsx';

interface SharedTripData {
  bookingRef: string;
  travellerFirstName: string;
  airportCode: string;
  terminal: string;
  pickupZone: string;
  corridorName: string;
  status: string;
  sosTriggered: boolean;
  estimatedPickupTime: string;
  routeDurationMins: number;
  currentLat: number;
  currentLng: number;
  driver: {
    firstName: string;
    vehicleModel: string;
    vehicleReg: string;
  } | null;
  stops: Array<{
    area: string;
    lat: number;
    lng: number;
    dropOrder: number;
  }>;
}

export function PublicTripTracker({
  shareToken,
  onExit,
}: {
  shareToken: string;
  onExit: () => void;
}) {
  const [trip, setTrip] = useState<SharedTripData | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    setLoading(true);
    fetch(`/api/public/track/${encodeURIComponent(shareToken)}`)
      .then(async (res) => {
        const data = await res.json();
        if (!res.ok) throw new Error(data.error || 'Trip not found');
        setTrip(data.trip);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load shared trip'))
      .finally(() => setLoading(false));
  }, [shareToken]);

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="bg-white border-b border-slate-200 px-6 h-16 flex items-center justify-between">
        <BrandLogo size="sm" />
        <button
          type="button"
          onClick={onExit}
          className="inline-flex items-center gap-1.5 text-xs font-semibold text-navy-900 hover:text-sky-700 cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Return to FLYPOOL</span>
        </button>
      </header>

      <main className="max-w-4xl mx-auto p-6 space-y-6">
        {loading && (
          <div className="bg-white border border-slate-200 rounded-xl p-8 text-center text-sm text-slate-600">
            Loading live airport ride status...
          </div>
        )}

        {error && (
          <div className="bg-white border border-red-200 rounded-xl p-8 text-center">
            <p className="text-sm font-semibold text-red-700">{error}</p>
            <button
              type="button"
              onClick={onExit}
              className="mt-4 px-4 py-2 text-xs font-semibold bg-navy-900 text-white rounded-lg cursor-pointer"
            >
              Go Home
            </button>
          </div>
        )}

        {trip && (
          <div className="space-y-6">
            {trip.sosTriggered && (
              <div className="p-4 rounded-xl bg-red-50 border border-red-300 flex items-start gap-3">
                <AlertTriangle className="w-5 h-5 text-red-600 shrink-0 mt-0.5" />
                <div>
                  <p className="text-sm font-bold text-red-800">
                    Emergency SOS Alert Active for {trip.travellerFirstName}
                  </p>
                  <p className="text-xs text-red-700 mt-0.5">
                    FLYPOOL Safety Desk has logged this incident. Coordinates shown below reflect the last reported corridor position.
                  </p>
                </div>
              </div>
            )}

            <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-100 pb-4">
                <div>
                  <p className="text-xs font-mono text-sky-600 font-semibold">
                    SHARED LIVE TRACKING · {trip.bookingRef}
                  </p>
                  <h1 className="text-xl font-bold text-navy-900 mt-1">
                    {trip.travellerFirstName}&apos;s Airport Transfer ({trip.airportCode} {trip.terminal})
                  </h1>
                  <p className="text-xs text-slate-500 mt-1">{trip.corridorName}</p>
                </div>
                <div className="text-right">
                  <p className="text-xs text-slate-500">Current Stage</p>
                  <p className="text-sm font-bold text-navy-900 capitalize">
                    {trip.status.replace('_', ' ')}
                  </p>
                </div>
              </div>

              <CorridorRouteMap
                airportCode={trip.airportCode}
                stops={trip.stops.map((s) => ({
                  label: s.area,
                  area: s.area,
                  lat: s.lat,
                  lng: s.lng,
                }))}
                liveCabPosition={{ lat: trip.currentLat, lng: trip.currentLng }}
                heightClass="h-[360px]"
              />

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-2">
                <div className="p-4 rounded-lg bg-slate-50 border border-slate-200">
                  <p className="text-xs text-slate-500">Airport Pickup Bay</p>
                  <p className="text-sm font-semibold text-navy-900 mt-0.5">{trip.pickupZone}</p>
                  <p className="text-xs text-slate-500 mt-1 font-mono">
                    Est. Corridor Duration: ~{trip.routeDurationMins} mins
                  </p>
                </div>
                <div className="p-4 rounded-lg bg-slate-50 border border-slate-200">
                  <div className="flex items-center gap-2 text-xs text-slate-500">
                    <Car className="w-3.5 h-3.5 text-sky-600" />
                    <span>Assigned Cab Partner</span>
                  </div>
                  {trip.driver ? (
                    <>
                      <p className="text-sm font-semibold text-navy-900 mt-0.5">
                        {trip.driver.firstName} · {trip.driver.vehicleModel}
                      </p>
                      <p className="text-xs font-mono text-slate-600 mt-0.5">
                        Reg: {trip.driver.vehicleReg}
                      </p>
                    </>
                  ) : (
                    <p className="text-sm font-medium text-slate-600 mt-0.5">
                      Driver allocation in progress
                    </p>
                  )}
                </div>
              </div>

              <div className="flex items-center gap-2 text-xs text-slate-500 pt-2">
                <ShieldCheck className="w-4 h-4 text-sky-600 shrink-0" />
                <span>
                  Privacy protected: Co-passenger details, phone numbers, and exact home addresses are hidden on shared links.
                </span>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
