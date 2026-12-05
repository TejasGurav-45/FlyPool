import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useMapsLibrary } from '@vis.gl/react-google-maps';
import { Loader2, MapPin, Search, X } from 'lucide-react';
import { CorridorPreset, MUMBAI_CORRIDOR_PRESETS } from '../../lib/airports.ts';

export interface SelectedDestination {
  name: string;
  area: string;
  lat: number;
  lng: number;
  placeId?: string;
}

interface DestinationAutocompleteProps {
  airportCode: string;
  value: SelectedDestination | null;
  onSelect: (dest: SelectedDestination) => void;
  placeholder?: string;
}

function isQuotaError(err: unknown): boolean {
  const text = String(err || '');
  return (
    text.includes('OVER_QUERY_LIMIT') ||
    text.includes('RESOURCE_EXHAUSTED') ||
    text.includes('Quota') ||
    text.includes('429')
  );
}

export function DestinationAutocomplete({
  airportCode,
  value,
  onSelect,
  placeholder = 'Search destination (e.g. Viviana Mall Thane, Hiranandani Powai, Mulund West)',
}: DestinationAutocompleteProps) {
  const placesLib = useMapsLibrary('places');
  const [inputValue, setInputValue] = useState(value?.name || '');
  const [suggestions, setSuggestions] = useState<google.maps.places.AutocompleteSuggestion[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  const [isOpen, setIsOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [retryCount, setRetryCount] = useState(0);

  const sessionTokenRef = useRef<google.maps.places.AutocompleteSessionToken | null>(null);
  const lastFetchedKeyRef = useRef<string | null>(null);
  const skipNextFetchRef = useRef(false);

  useEffect(() => {
    if (value?.name && value.name !== inputValue) {
      skipNextFetchRef.current = true;
      setInputValue(value.name);
    }
  }, [value?.name]);

  const trimmed = inputValue.trim();

  useEffect(() => {
    if (!placesLib) return;

    if (skipNextFetchRef.current) {
      skipNextFetchRef.current = false;
      setSuggestions([]);
      setIsOpen(false);
      return;
    }

    if (trimmed.length < 3) {
      lastFetchedKeyRef.current = null;
      setSuggestions([]);
      setIsLoading(false);
      setError(null);
      return;
    }

    const requestKey = `${trimmed}::${airportCode}::${retryCount}`;
    if (lastFetchedKeyRef.current === requestKey) return;

    let cancelled = false;
    let completed = false;

    const timerId = window.setTimeout(() => {
      if (cancelled) return;
      lastFetchedKeyRef.current = requestKey;

      const { AutocompleteSessionToken, AutocompleteSuggestion } = placesLib;
      if (!sessionTokenRef.current) {
        sessionTokenRef.current = new AutocompleteSessionToken();
      }

      setIsLoading(true);
      setError(null);

      AutocompleteSuggestion.fetchAutocompleteSuggestions({
        input: trimmed,
        includedRegionCodes: ['in'],
        language: 'en',
        region: 'in',
        sessionToken: sessionTokenRef.current,
      })
        .then((res) => {
          if (cancelled) return;
          completed = true;
          const list = res?.suggestions || [];
          setSuggestions(list);
          setIsOpen(list.length > 0);
          setIsLoading(false);
        })
        .catch((err: unknown) => {
          if (cancelled) return;
          completed = true;
          setSuggestions([]);
          setIsLoading(false);
          if (isQuotaError(err)) {
            window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
          }
          setError('Live Places autocomplete unavailable. Use a Mumbai corridor quick-pick below.');
          console.error('Places AutocompleteSuggestion failed:', err);
        });
    }, 300);

    return () => {
      cancelled = true;
      window.clearTimeout(timerId);
      if (!completed) {
        if (lastFetchedKeyRef.current === requestKey) {
          lastFetchedKeyRef.current = null;
        }
        setIsLoading(false);
      }
    };
  }, [placesLib, trimmed, airportCode, retryCount]);

  const handleSelectSuggestion = useCallback(
    async (suggestion: google.maps.places.AutocompleteSuggestion) => {
      if (!placesLib || !suggestion.placePrediction) return;
      const prediction = suggestion.placePrediction;
      const place = prediction.toPlace();
      try {
        setIsLoading(true);
        await place.fetchFields({
          fields: ['displayName', 'formattedAddress', 'location'],
        });
        const loc = place.location;
        if (!loc) {
          setError('Selected place does not include coordinates.');
          setIsLoading(false);
          return;
        }
        const lat = typeof loc.lat === 'function' ? loc.lat() : Number(loc.lat);
        const lng = typeof loc.lng === 'function' ? loc.lng() : Number(loc.lng);
        const formatted = place.formattedAddress || prediction.text.text;
        const area =
          place.displayName ||
          prediction.mainText?.text ||
          formatted.split(',')[0] ||
          'Destination';

        skipNextFetchRef.current = true;
        setInputValue(formatted);
        setSuggestions([]);
        setIsOpen(false);
        sessionTokenRef.current = null;
        lastFetchedKeyRef.current = null;
        setIsLoading(false);

        onSelect({
          name: formatted,
          area,
          lat,
          lng,
          placeId: prediction.placeId || '',
        });
      } catch (err) {
        setIsLoading(false);
        if (isQuotaError(err)) {
          window.dispatchEvent(new CustomEvent('gmp-quota-exceeded'));
        }
        console.error('Place fetchFields failed:', err);
        setError('Could not load coordinates for that place. Try a corridor quick-pick below.');
      }
    },
    [placesLib, onSelect]
  );

  const handlePresetPick = (preset: CorridorPreset) => {
    skipNextFetchRef.current = true;
    setInputValue(preset.address);
    setSuggestions([]);
    setIsOpen(false);
    setError(null);
    onSelect({
      name: preset.address,
      area: preset.area,
      lat: preset.lat,
      lng: preset.lng,
    });
  };

  return (
    <div className="space-y-2.5">
      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
        <input
          type="text"
          value={inputValue}
          onChange={(e) => {
            setInputValue(e.target.value);
            setIsOpen(true);
          }}
          onFocus={() => {
            if (suggestions.length > 0) setIsOpen(true);
          }}
          placeholder={placeholder}
          className="w-full pl-10 pr-10 py-2.5 text-sm bg-white border border-slate-300 rounded-lg text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-sky-500/30 focus:border-sky-600 transition-colors"
          aria-label="Destination address search"
        />
        {isLoading ? (
          <Loader2 className="w-4 h-4 text-sky-600 animate-spin absolute right-3.5 top-1/2 -translate-y-1/2" />
        ) : inputValue ? (
          <button
            type="button"
            onClick={() => {
              setInputValue('');
              setSuggestions([]);
              setIsOpen(false);
            }}
            className="absolute right-3 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700 p-0.5"
            aria-label="Clear destination"
          >
            <X className="w-4 h-4" />
          </button>
        ) : null}

        {isOpen && suggestions.length > 0 && (
          <ul
            role="listbox"
            className="absolute z-30 left-0 right-0 mt-1.5 bg-white border border-slate-200 rounded-lg shadow-lg overflow-hidden divide-y divide-slate-100 max-h-64 overflow-y-auto"
          >
            {suggestions.map((s) => {
              const pred = s.placePrediction;
              if (!pred) return null;
              return (
                <li key={pred.placeId || pred.text.text}>
                  <button
                    type="button"
                    onClick={() => void handleSelectSuggestion(s)}
                    className="w-full text-left px-3.5 py-2.5 hover:bg-slate-50 transition-colors flex items-start gap-2.5"
                  >
                    <MapPin className="w-4 h-4 text-sky-600 mt-0.5 shrink-0" />
                    <span className="text-sm text-slate-800 leading-snug">{pred.text.text}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {error && (
        <div className="flex items-center justify-between text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-3 py-1.5">
          <span>{error}</span>
          <button
            type="button"
            onClick={() => {
              lastFetchedKeyRef.current = null;
              setRetryCount((c) => c + 1);
            }}
            className="font-semibold underline ml-2 whitespace-nowrap shrink-0"
          >
            Retry
          </button>
        </div>
      )}

      {airportCode === 'BOM' && (
        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
          <span className="text-xs text-slate-500 mr-1">Mumbai hubs:</span>
          {MUMBAI_CORRIDOR_PRESETS.map((preset) => {
            const active = value?.area === preset.area;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => handlePresetPick(preset)}
                className={`px-2.5 py-1 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 ${
                  active
                    ? 'bg-navy-900 text-white border-navy-900'
                    : 'bg-slate-50 text-slate-700 border-slate-200 hover:border-slate-400 hover:bg-white'
                }`}
              >
                {preset.area}
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
