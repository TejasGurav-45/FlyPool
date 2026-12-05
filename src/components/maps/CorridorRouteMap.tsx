import React, { useEffect, useRef, useState } from 'react';
import {
  AdvancedMarker,
  Map as GoogleMap,
  useMap,
  useMapsLibrary,
} from '@vis.gl/react-google-maps';
import { getAirportByCode } from '../../lib/airports.ts';

export interface RouteStopPoint {
  label: string;
  area: string;
  lat: number;
  lng: number;
  isNewPassenger?: boolean;
}

interface CorridorRouteMapProps {
  airportCode: string;
  stops: RouteStopPoint[];
  liveCabPosition?: { lat: number; lng: number } | null;
  heightClass?: string;
  onRouteMetrics?: (metrics: { distanceKm: number; durationMins: number }) => void;
}

type ComputeRoutesPromise = ReturnType<
  typeof google.maps.routes.Route.computeRoutes
>;

function isQuotaError(err: unknown): boolean {
  const text = String(err || '');
  return (
    text.includes('OVER_QUERY_LIMIT') ||
    text.includes('RESOURCE_EXHAUSTED') ||
    text.includes('Quota') ||
    text.includes('429')
  );
}

function RoutePolylineLayer({
  origin,
  destination,
  intermediates,
  onRouteMetrics,
}: {
  origin: { lat: number; lng: number };
  destination: { lat: number; lng: number };
  intermediates: Array<{ lat: number; lng: number }>;
  onRouteMetrics?: (metrics: { distanceKm: number; durationMins: number }) => void;
}) {
  const map = useMap();
  const routesLib = useMapsLibrary('routes');

  const polylinesRef = useRef<google.maps.Polyline[]>([]);
  const lastFetchedKeyRef = useRef<string | null>(null);
  const inFlightRef = useRef<{ key: string; promise: ComputeRoutesPromise } | null>(null);
  const originRef = useRef(origin);
  const destRef = useRef(destination);
  const intermediatesRef = useRef(intermediates);
  const callbackRef = useRef(onRouteMetrics);

  useEffect(() => {
    originRef.current = origin;
    destRef.current = destination;
    intermediatesRef.current = intermediates;
    callbackRef.current = onRouteMetrics;
  });

  const originKey = `${origin.lat.toFixed(4)},${origin.lng.toFixed(4)}`;
  const destKey = `${destination.lat.toFixed(4)},${destination.lng.toFixed(4)}`;
  const intermediatesKey = intermediates
    .map((p) => `${p.lat.toFixed(4)},${p.lng.toFixed(4)}`)
    .join('|');

  useEffect(() => {
    if (!map || !routesLib || !originKey || !destKey) return;

    const requestKey = `${originKey}->${intermediatesKey}->${destKey}`;
    if (lastFetchedKeyRef.current === requestKey) {
      polylinesRef.current.forEach((p) => {
        if (p.getMap() !== map) p.setMap(map);
      });
      return;
    }

    let cancelled = false;
    let activePromise: ComputeRoutesPromise;

    if (inFlightRef.current?.key === requestKey) {
      activePromise = inFlightRef.current.promise;
    } else {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
      lastFetchedKeyRef.current = null;

      const request: google.maps.routes.ComputeRoutesRequest = {
        origin: originRef.current,
        destination: destRef.current,
        ...(intermediatesKey && intermediatesRef.current.length > 0
          ? {
              intermediates: intermediatesRef.current.map((pt) => ({ location: pt })),
            }
          : {}),
        travelMode: 'DRIVING',
        fields: ['path', 'distanceMeters', 'durationMillis', 'viewport'],
      };

      activePromise = routesLib.Route.computeRoutes(request);
      inFlightRef.current = { key: requestKey, promise: activePromise };
    }

    activePromise
      .then((res) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) {
          inFlightRef.current = null;
        }
        lastFetchedKeyRef.current = requestKey;
        const primaryRoute = res?.routes?.[0];
        if (!primaryRoute) return;

        const newPolylines = primaryRoute.createPolylines();
        newPolylines.forEach((polyline: google.maps.Polyline) => {
          polyline.setOptions({
            strokeColor: '#0284C7',
            strokeOpacity: 0.92,
            strokeWeight: 5,
          });
          polyline.setMap(map);
        });
        polylinesRef.current = newPolylines;

        if (primaryRoute.viewport) {
          map.fitBounds(primaryRoute.viewport, 48);
        }

        if (primaryRoute.distanceMeters && primaryRoute.durationMillis) {
          callbackRef.current?.({
            distanceKm: Number((primaryRoute.distanceMeters / 1000).toFixed(1)),
            durationMins: Math.round(primaryRoute.durationMillis / 60000),
          });
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        if (inFlightRef.current?.key === requestKey) {
          inFlightRef.current = null;
        }
        lastFetchedKeyRef.current = requestKey;
        if (isQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        console.error('Routes API computeRoutes failed:', err);
      });

    return () => {
      cancelled = true;
    };
  }, [map, routesLib, originKey, destKey, intermediatesKey]);

  useEffect(() => {
    return () => {
      polylinesRef.current.forEach((p) => p.setMap(null));
      polylinesRef.current = [];
    };
  }, []);

  return null;
}

export function CorridorRouteMap({
  airportCode,
  stops,
  liveCabPosition,
  heightClass = 'h-[360px]',
  onRouteMetrics,
}: CorridorRouteMapProps) {
  const airport = getAirportByCode(airportCode);
  const [routeSummary, setRouteSummary] = useState<{ distanceKm: number; durationMins: number } | null>(
    null
  );

  const apiKey = import.meta.env.VITE_GOOGLE_MAPS_API_KEY;
  const origin = { lat: airport.lat, lng: airport.lng };
  const validStops = stops.filter((s) => !Number.isNaN(s.lat) && !Number.isNaN(s.lng));
  const finalStop = validStops[validStops.length - 1] || null;
  const intermediateStops =
    validStops.length > 1
      ? validStops.slice(0, -1).map((s) => ({ lat: s.lat, lng: s.lng }))
      : [];

  if (!apiKey) {
    return (
      <div
        className={`${heightClass} w-full rounded-xl border border-slate-200 bg-slate-50 flex flex-col items-center justify-center p-6 text-center`}
      >
        <p className="text-sm font-semibold text-navy-900">
          {airport.shortName} → {validStops.map((s) => s.area).join(' → ') || 'Select Destination'}
        </p>
        <p className="text-xs text-slate-500 mt-1">
          Configure VITE_GOOGLE_MAPS_API_KEY to enable live Google Maps route rendering.
        </p>
      </div>
    );
  }

  return (
    <div className={`relative w-full ${heightClass} rounded-xl overflow-hidden border border-slate-200 bg-slate-100`}>
      <GoogleMap
        defaultCenter={origin}
        defaultZoom={11}
        mapId="DEMO_MAP_ID"
        gestureHandling="greedy"
        fullscreenControl={false}
        streetViewControl={false}
        mapTypeControl={false}
        internalUsageAttributionIds={['gmp_mcp_codeassist_v1_aistudio']}
        style={{ width: '100%', height: '100%' }}
      >
        <AdvancedMarker position={origin} title={airport.name}>
          <div className="px-2.5 py-1 rounded-md bg-navy-900 text-white text-xs font-semibold shadow-md border border-white/80 whitespace-nowrap">
            {airport.code} Airport
          </div>
        </AdvancedMarker>

        {validStops.map((stop, idx) => (
          <AdvancedMarker
            key={`${stop.area}-${idx}-${stop.lat.toFixed(3)}`}
            position={{ lat: stop.lat, lng: stop.lng }}
            title={stop.label}
          >
            <div
              className={`px-2.5 py-1 rounded-md text-xs font-semibold shadow-md border whitespace-nowrap ${
                stop.isNewPassenger
                  ? 'bg-sky-600 text-white border-white'
                  : 'bg-white text-navy-900 border-navy-900/30'
              }`}
            >
              Drop {idx + 1} · {stop.area}
            </div>
          </AdvancedMarker>
        ))}

        {liveCabPosition && (
          <AdvancedMarker position={liveCabPosition} title="Shared Cab Live Location">
            <div className="px-2.5 py-1 rounded-md bg-emerald-700 text-white text-xs font-bold shadow-lg border-2 border-white whitespace-nowrap">
              FLYPOOL Cab
            </div>
          </AdvancedMarker>
        )}

        {finalStop && (
          <RoutePolylineLayer
            origin={origin}
            destination={{ lat: finalStop.lat, lng: finalStop.lng }}
            intermediates={intermediateStops}
            onRouteMetrics={(m) => {
              setRouteSummary(m);
              onRouteMetrics?.(m);
            }}
          />
        )}
      </GoogleMap>

      {routeSummary && (
        <div className="absolute bottom-3 left-3 bg-white/95 backdrop-blur-xs border border-slate-200 rounded-lg px-3 py-1.5 shadow-sm text-xs text-slate-700 font-mono tabular-nums">
          Google Routes: {routeSummary.distanceKm} km · {routeSummary.durationMins} mins
        </div>
      )}
    </div>
  );
}
