import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  Clock,
  IndianRupee,
  PlaneLanding,
  Route,
  ShieldCheck,
  Users,
} from 'lucide-react';
import { BrandLogo } from './BrandLogo.tsx';
import { MUMBAI_CORRIDOR_PRESETS } from '../lib/airports.ts';
import { calculateCabFareInr, DEFAULT_MATCHING_CONFIG, SplitMethod } from '../lib/matching.ts';

interface PublicCorridor {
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
  estimatedPerSeatInr: number;
  routeOverlapScore: number;
  status: string;
}

interface LandingPageProps {
  isAuthenticated: boolean;
  userName?: string;
  onPrimaryAction: () => void;
  onBecomeDriver: () => void;
}

const FAQS = [
  {
    q: 'How does FLYPOOL match passengers who land at the same airport?',
    a: 'Our matching engine checks five parameters together: same arrival airport, same flight or aligned landing plus baggage window, directional highway bearing, multi-stop route overlap percentage, and maximum acceptable detour time. Opposite corridors like Bandra and Thane are never combined.',
  },
  {
    q: 'What if my flight is delayed or baggage takes longer?',
    a: 'Each shared ride group tracks an arrival-to-pickup buffer (typically 20–35 minutes). If your flight shifts significantly outside your pool window, you can switch to the next aligned arrival wave at no extra platform fee.',
  },
  {
    q: 'How is the shared cab fare split between co-passengers?',
    a: 'You can choose Equal Split (total fare divided evenly across seats) or Distance-Based Split (weighted by each passenger’s distance from the airport, so a Powai or Mulund drop pays proportionally less than a Thane drop). All prices shown before confirmation are transparent illustrative estimates.',
  },
  {
    q: 'How does FLYPOOL protect passenger safety and personal privacy?',
    a: 'Travellers complete ID and flight PNR verification workflows, drivers undergo licence, Aadhaar, and police clearance checks, and phone numbers or precise home locations are never shared with unauthorized users. Every ride includes a live trip-sharing link and Emergency SOS alert.',
  },
];

function AnimatedCorridorIllustration() {
  return (
    <div className="bg-navy-950 rounded-xl border border-navy-800 p-6 text-white">
      <div className="flex items-center justify-between text-xs text-slate-300 pb-4 border-b border-white/10">
        <span className="font-mono text-sky-400">FLIGHT 6E 5032 · BLR → BOM T2</span>
        <span className="font-mono tabular-nums text-slate-300">4 Co-Passengers · 1 Shared Cab</span>
      </div>

      <svg
        viewBox="0 0 640 190"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        className="w-full h-auto mt-4"
        role="img"
        aria-label="Animated Mumbai Airport Terminal 2 to Powai, Mulund, and Thane shared cab route diagram"
      >
        {/* Route Base Path */}
        <path
          d="M 52 108 C 160 108, 185 72, 278 72 C 360 72, 390 104, 465 96 C 520 90, 545 64, 588 64"
          stroke="#1E3A5F"
          strokeWidth="6"
          strokeLinecap="round"
        />
        {/* Animated Sky Blue Route Flow */}
        <path
          d="M 52 108 C 160 108, 185 72, 278 72 C 360 72, 390 104, 465 96 C 520 90, 545 64, 588 64"
          stroke="#38BDF8"
          strokeWidth="3.5"
          strokeLinecap="round"
          strokeDasharray="10 10"
        >
          <animate
            attributeName="stroke-dashoffset"
            from="120"
            to="0"
            dur="4.5s"
            repeatCount="indefinite"
          />
        </path>

        {/* Moving Cab Node */}
        <circle r="7" fill="#FFFFFF" stroke="#0284C7" strokeWidth="3">
          <animateMotion
            dur="7s"
            repeatCount="indefinite"
            path="M 52 108 C 160 108, 185 72, 278 72 C 360 72, 390 104, 465 96 C 520 90, 545 64, 588 64"
          />
        </circle>

        {/* Stop 0: Mumbai Airport T2 */}
        <circle cx="52" cy="108" r="9" fill="#0284C7" stroke="#FFFFFF" strokeWidth="2.5" />
        <text x="52" y="138" textAnchor="middle" fill="#FFFFFF" fontSize="12" fontWeight="700">
          Mumbai T2
        </text>
        <text x="52" y="155" textAnchor="middle" fill="#94A3B8" fontSize="10">
          P4 Pickup Bay 12
        </text>

        {/* Stop 1: Powai */}
        <circle cx="278" cy="72" r="7" fill="#0B1F3A" stroke="#38BDF8" strokeWidth="2.5" />
        <text x="278" y="48" textAnchor="middle" fill="#FFFFFF" fontSize="12" fontWeight="600">
          Drop 1 · Powai
        </text>
        <text x="278" y="102" textAnchor="middle" fill="#94A3B8" fontSize="10">
          9.8 km · 1 pax
        </text>

        {/* Stop 2: Mulund */}
        <circle cx="456" cy="96" r="7" fill="#0B1F3A" stroke="#38BDF8" strokeWidth="2.5" />
        <text x="456" y="126" textAnchor="middle" fill="#FFFFFF" fontSize="12" fontWeight="600">
          Drop 2 · Mulund
        </text>
        <text x="456" y="143" textAnchor="middle" fill="#94A3B8" fontSize="10">
          19.2 km · 1 pax
        </text>

        {/* Stop 3: Thane */}
        <circle cx="588" cy="64" r="8" fill="#38BDF8" stroke="#FFFFFF" strokeWidth="2.5" />
        <text x="580" y="38" textAnchor="middle" fill="#FFFFFF" fontSize="12" fontWeight="700">
          Drop 3 · Thane
        </text>
        <text x="580" y="94" textAnchor="middle" fill="#94A3B8" fontSize="10">
          24.5 km · 2 pax
        </text>
      </svg>

      <div className="grid grid-cols-3 gap-4 pt-4 mt-2 border-t border-white/10 text-left">
        <div>
          <p className="text-xs text-slate-400">Solo Taxi Estimate</p>
          <p className="text-base font-mono tabular-nums text-slate-300 line-through">₹1,080</p>
        </div>
        <div>
          <p className="text-xs text-slate-400">FLYPOOL Share (4 Pax)</p>
          <p className="text-base font-mono tabular-nums font-semibold text-sky-400">₹315 / seat</p>
        </div>
        <div>
          <p className="text-xs text-slate-400">Illustrative Savings</p>
          <p className="text-base font-mono tabular-nums font-semibold text-white">Up to 71%</p>
        </div>
      </div>
    </div>
  );
}

export function LandingPage({
  isAuthenticated,
  userName,
  onPrimaryAction,
  onBecomeDriver,
}: LandingPageProps) {
  const [selectedCorridorId, setSelectedCorridorId] = useState('thane');
  const [riderCount, setRiderCount] = useState(3);
  const [splitMethod, setSplitMethod] = useState<SplitMethod>('equal');
  const [commissionPct, setCommissionPct] = useState(12);
  const [openFaq, setOpenFaq] = useState<number | null>(0);
  const [publicCorridors, setPublicCorridors] = useState<PublicCorridor[]>([]);

  useEffect(() => {
    fetch('/api/public/corridors')
      .then((r) => (r.ok ? r.json() : { corridors: [] }))
      .then((d) => setPublicCorridors(d.corridors || []))
      .catch(() => {});

    fetch('/api/public/config')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.config?.commissionPct) setCommissionPct(d.config.commissionPct);
      })
      .catch(() => {});
  }, []);

  const corridor =
    MUMBAI_CORRIDOR_PRESETS.find((c) => c.id === selectedCorridorId) || MUMBAI_CORRIDOR_PRESETS[0];
  const soloEstimate = calculateCabFareInr(corridor.typicalKm, 'sedan', DEFAULT_MATCHING_CONFIG, 0);
  const sharedCabTotal = calculateCabFareInr(
    corridor.typicalKm + (riderCount > 1 ? 2.4 : 0),
    riderCount >= 4 ? 'suv' : 'sedan',
    DEFAULT_MATCHING_CONFIG,
    Math.max(0, riderCount - 1)
  );
  const equalPerPax = Math.round(sharedCabTotal / riderCount / 5) * 5;
  const distanceEarlierDrop = Math.round(sharedCabTotal * (0.76 / riderCount) / 5) * 5;
  const distanceFarDrop = Math.round(sharedCabTotal * (1.16 / riderCount) / 5) * 5;
  const displayedPerPax = splitMethod === 'equal' ? equalPerPax : distanceFarDrop;
  const savingsInr = Math.max(0, soloEstimate - displayedPerPax);
  const savingsPct = Math.round((savingsInr / soloEstimate) * 100);
  const platformFeeInr = Math.round((sharedCabTotal * commissionPct) / 100);
  const driverPayoutInr = sharedCabTotal - platformFeeInr;

  return (
    <div className="min-h-screen bg-white text-slate-900">
      {/* Top Bar Contract: Exactly 3 zones separated by gap-8 */}
      <header className="sticky top-0 z-40 bg-white/95 backdrop-blur-xs border-b border-slate-200">
        <div className="max-w-7xl mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a href="#top" className="whitespace-nowrap shrink-0">
            <BrandLogo />
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-slate-600">
            <a href="#how-it-works" className="hover:text-navy-900 transition-colors whitespace-nowrap shrink-0">
              How It Works
            </a>
            <a href="#calculator" className="hover:text-navy-900 transition-colors whitespace-nowrap shrink-0">
              Fare Calculator
            </a>
            <a href="#corridors" className="hover:text-navy-900 transition-colors whitespace-nowrap shrink-0">
              Corridors
            </a>
            <a href="#safety" className="hover:text-navy-900 transition-colors whitespace-nowrap shrink-0">
              Safety
            </a>
            <a href="#faq" className="hover:text-navy-900 transition-colors whitespace-nowrap shrink-0">
              FAQ
            </a>
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={onPrimaryAction}
              className="px-4 py-2 text-sm font-semibold text-white bg-navy-900 hover:bg-navy-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isAuthenticated ? `Open App (${userName?.split(' ')[0] || 'Account'})` : 'Book Shared Ride'}
            </button>
          </div>
        </div>
      </header>

      {/* Hero Section */}
      <section id="top" className="max-w-7xl mx-auto px-6 pt-12 pb-16 lg:pt-16 lg:pb-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-stretch">
          <div className="lg:col-span-6 flex flex-col justify-between space-y-8">
            <div className="space-y-5">
              <p className="text-sm font-medium text-sky-600">
                Mumbai CSMIA · Delhi IGI · Bengaluru KIA · Hyderabad RGIA
              </p>
              <h1
                className="font-extrabold text-navy-900 tracking-tight leading-[1.08]"
                style={{
                  fontSize: 'clamp(2.25rem, 4vw, 3.6rem)',
                  textWrap: 'balance',
                }}
              >
                Your Flight Has Landed. Your Ride Is Waiting.
              </h1>
              <p className="text-base lg:text-lg text-slate-600 leading-relaxed max-w-xl">
                Share your airport ride with verified travellers heading your way. Save money, travel smarter.
              </p>
              <p className="text-sm font-semibold text-navy-900">
                Land Together. Ride Together. Pay Less.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-2">
                <button
                  type="button"
                  onClick={onPrimaryAction}
                  className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-white bg-sky-600 hover:bg-sky-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>Book a Shared Ride</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={onBecomeDriver}
                  className="inline-flex items-center gap-2 px-6 py-3 text-sm font-semibold text-navy-900 bg-white border border-slate-300 hover:border-navy-900 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  Become a Driver
                </button>
              </div>
            </div>

            <AnimatedCorridorIllustration />
          </div>

          <div className="lg:col-span-6 flex flex-col">
            <div className="relative flex-1 min-h-[380px] rounded-xl overflow-hidden bg-navy-900 border border-slate-200">
              <img
                src="/src/assets/images/hero_airport_transfer_1796492056464.jpg"
                alt="Mumbai International Airport Terminal 2 arrivals canopy with waiting executive shared transfer cab"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-navy-950/90 via-navy-950/50 to-transparent p-6 text-white">
                <p className="text-xs font-mono text-sky-300">
                  MUMBAI TERMINAL 2 · LEVEL P4 SHARED BAY
                </p>
                <p className="text-lg font-bold mt-1">
                  Flight-synchronized airport pickup without taxi queue surges
                </p>
                <p className="text-xs text-slate-200 mt-1">
                  Matched by arrival bank, baggage time, and route overlap across Thane, Mulund, Powai, Navi Mumbai & Bandra.
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Full-Width Quantitative Proof Strip below the Hero Split */}
        <div className="mt-12 pt-8 border-t border-slate-200 grid grid-cols-2 lg:grid-cols-4 gap-8">
          <div>
            <p className="text-2xl lg:text-3xl font-bold font-mono tabular-nums text-navy-900">
              45–68%
            </p>
            <p className="text-sm text-slate-600 mt-1">
              Illustrative fare savings on Mumbai–Thane & Navi Mumbai airport corridors
            </p>
          </div>
          <div>
            <p className="text-2xl lg:text-3xl font-bold font-mono tabular-nums text-navy-900">
              3.2x
            </p>
            <p className="text-sm text-slate-600 mt-1">
              Higher vehicle seat occupancy per airport departure bay slot
            </p>
          </div>
          <div>
            <p className="text-2xl lg:text-3xl font-bold font-mono tabular-nums text-navy-900">
              ≤ 12 min
            </p>
            <p className="text-sm text-slate-600 mt-1">
              Maximum corridor detour ceiling enforced by route-overlap scoring
            </p>
          </div>
          <div>
            <p className="text-2xl lg:text-3xl font-bold font-mono tabular-nums text-navy-900">
              100%
            </p>
            <p className="text-sm text-slate-600 mt-1">
              Upfront split transparency before booking confirmation
            </p>
          </div>
        </div>
      </section>

      {/* How It Works — Asymmetric Numbered Editorial Sequence */}
      <section id="how-it-works" className="bg-slate-50 border-y border-slate-200 py-16 lg:py-20">
        <div className="max-w-7xl mx-auto px-6">
          <div className="max-w-2xl">
            <h2 className="text-3xl font-bold text-navy-900 tracking-tight">
              Built around flight landings, not random street pickups
            </h2>
            <p className="text-slate-600 mt-3 leading-relaxed">
              Standard ride-hailing treats airports like ordinary pins. FLYPOOL synchronizes arrivals, baggage claim buffers, and outbound expressways into one predictable shared departure.
            </p>
          </div>

          <div className="mt-12 grid grid-cols-1 lg:grid-cols-12 gap-8">
            <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl p-7 flex flex-col justify-between">
              <div>
                <p className="text-xs font-mono text-sky-600 font-semibold">01. Flight & Destination</p>
                <h3 className="text-xl font-bold text-navy-900 mt-2">
                  Enter your flight number and drop location
                </h3>
                <p className="text-sm text-slate-600 mt-3 leading-relaxed">
                  Select your arrival airport (such as Mumbai CSMIA T2), enter your flight code like 6E 5032 or AI 865, and pick your destination with Google Maps autocomplete.
                </p>
              </div>
              <div className="mt-6 pt-4 border-t border-slate-100 text-xs text-slate-500 flex items-center gap-2">
                <PlaneLanding className="w-4 h-4 text-sky-600 shrink-0" />
                <span>Factors in 15–30 min terminal baggage claim automatically</span>
              </div>
            </div>

            <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-6">
              <div className="bg-white border border-slate-200 rounded-xl p-7">
                <p className="text-xs font-mono text-sky-600 font-semibold">02. Smart Corridor Match</p>
                <h3 className="text-lg font-bold text-navy-900 mt-2">
                  Route-overlap matching, never opposite directions
                </h3>
                <p className="text-sm text-slate-600 mt-2.5 leading-relaxed">
                  Travellers heading along the same expressway (Powai → Mulund → Thane) are paired with strict detour and waiting-time caps.
                </p>
                <div className="mt-5 pt-4 border-t border-slate-100 text-xs text-slate-500 flex items-center gap-2">
                  <Route className="w-4 h-4 text-sky-600 shrink-0" />
                  <span>Directional bearing + multi-stop overlap engine</span>
                </div>
              </div>

              <div className="bg-white border border-slate-200 rounded-xl p-7">
                <p className="text-xs font-mono text-sky-600 font-semibold">03. Split Fare & Ride</p>
                <h3 className="text-lg font-bold text-navy-900 mt-2">
                  Lock your seat, split fairly, track live
                </h3>
                <p className="text-sm text-slate-600 mt-2.5 leading-relaxed">
                  Choose equal or distance-based fare splitting, meet your verified cab partner at the terminal pickup bay, and share live trip status with family.
                </p>
                <div className="mt-5 pt-4 border-t border-slate-100 text-xs text-slate-500 flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-sky-600 shrink-0" />
                  <span>Emergency SOS & privacy-masked co-passenger details</span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Interactive Fare-Sharing Calculator */}
      <section id="calculator" className="max-w-7xl mx-auto px-6 py-16 lg:py-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
          <div className="lg:col-span-5 space-y-5">
            <p className="text-xs font-mono text-sky-600 font-semibold">TRANSPARENT PRICING</p>
            <h2 className="text-3xl font-bold text-navy-900 tracking-tight">
              Interactive Airport Fare-Sharing Calculator
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Estimate your per-passenger contribution from Mumbai Airport (CSMIA) across popular corridors. Switch between equal splitting and distance-based splitting before confirming any ride.
            </p>

            <div className="space-y-4 pt-2">
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-2">
                  Select Mumbai Corridor (from CSMIA BOM)
                </label>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                  {MUMBAI_CORRIDOR_PRESETS.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      onClick={() => setSelectedCorridorId(preset.id)}
                      className={`px-3 py-2 text-xs font-semibold rounded-lg border text-left transition-colors cursor-pointer ${
                        selectedCorridorId === preset.id
                          ? 'bg-navy-900 text-white border-navy-900'
                          : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400'
                      }`}
                    >
                      {preset.area}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="flex justify-between text-xs font-semibold text-slate-700 mb-2">
                  <span>Co-Passengers Sharing Cab</span>
                  <span className="font-mono tabular-nums text-navy-900">{riderCount} Travellers</span>
                </div>
                <div className="grid grid-cols-4 gap-2">
                  {[1, 2, 3, 4].map((count) => (
                    <button
                      key={count}
                      type="button"
                      onClick={() => setRiderCount(count)}
                      className={`py-2 text-xs font-semibold rounded-lg border transition-colors cursor-pointer ${
                        riderCount === count
                          ? 'bg-sky-600 text-white border-sky-600'
                          : 'bg-white text-slate-700 border-slate-200 hover:border-slate-400'
                      }`}
                    >
                      {count} {count === 1 ? 'Solo' : 'Pax'}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-2">
                  Fare-Splitting Method
                </label>
                <div className="inline-flex p-1 bg-slate-100 rounded-lg border border-slate-200 w-full">
                  <button
                    type="button"
                    onClick={() => setSplitMethod('equal')}
                    className={`flex-1 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                      splitMethod === 'equal'
                        ? 'bg-white text-navy-900 shadow-xs'
                        : 'text-slate-600 hover:text-navy-900'
                    }`}
                  >
                    Equal Split
                  </button>
                  <button
                    type="button"
                    onClick={() => setSplitMethod('distance')}
                    className={`flex-1 py-2 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                      splitMethod === 'distance'
                        ? 'bg-white text-navy-900 shadow-xs'
                        : 'text-slate-600 hover:text-navy-900'
                    }`}
                  >
                    Distance-Based Split
                  </button>
                </div>
              </div>
            </div>
          </div>

          <div className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-7">
            <div className="flex flex-wrap items-baseline justify-between gap-4 pb-5 border-b border-slate-200">
              <div>
                <p className="text-xs font-mono text-slate-500">
                  MUMBAI AIRPORT (BOM) → {corridor.area.toUpperCase()} · {corridor.typicalKm} KM
                </p>
                <h3 className="text-2xl font-bold text-navy-900 mt-1">
                  Illustrative Estimate Breakdown
                </h3>
              </div>
              <span className="text-xs text-slate-500 font-medium">
                Demo pricing · Illustrative estimates only
              </span>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-6 py-6 border-b border-slate-200">
              <div>
                <p className="text-xs text-slate-500">Your Estimated Share</p>
                <p className="text-3xl font-extrabold font-mono tabular-nums text-navy-900 mt-1">
                  ₹{displayedPerPax.toLocaleString('en-IN')}
                </p>
                <p className="text-xs text-slate-500 mt-1">
                  {splitMethod === 'distance' && riderCount > 1
                    ? `Earlier drop pays ~₹${distanceEarlierDrop}`
                    : `Equal across ${riderCount} seat(s)`}
                </p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Solo Airport Cab</p>
                <p className="text-2xl font-bold font-mono tabular-nums text-slate-400 line-through mt-1">
                  ₹{soloEstimate.toLocaleString('en-IN')}
                </p>
                <p className="text-xs text-slate-500 mt-1">Individual AC Sedan estimate</p>
              </div>
              <div>
                <p className="text-xs text-slate-500">Estimated Savings</p>
                <p className="text-2xl font-bold font-mono tabular-nums text-emerald-700 mt-1">
                  ₹{savingsInr.toLocaleString('en-IN')} ({savingsPct}%)
                </p>
                <p className="text-xs text-slate-500 mt-1">Per trip savings</p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 py-5 text-sm">
              <div className="flex items-center justify-between sm:block">
                <span className="text-xs text-slate-500">Total Shared Cab Fare</span>
                <p className="font-mono tabular-nums font-semibold text-navy-900 mt-0.5">
                  ₹{sharedCabTotal.toLocaleString('en-IN')}
                </p>
              </div>
              <div className="flex items-center justify-between sm:block">
                <span className="text-xs text-slate-500">Platform Commission ({commissionPct}%)</span>
                <p className="font-mono tabular-nums font-semibold text-slate-700 mt-0.5">
                  ₹{platformFeeInr.toLocaleString('en-IN')}
                </p>
              </div>
              <div className="flex items-center justify-between sm:block">
                <span className="text-xs text-slate-500">Driver Partner Earnings</span>
                <p className="font-mono tabular-nums font-semibold text-sky-700 mt-0.5">
                  ₹{driverPayoutInr.toLocaleString('en-IN')}
                </p>
              </div>
            </div>

            <div className="pt-4 border-t border-slate-100 flex flex-wrap items-center justify-between gap-4">
              <p className="text-xs text-slate-500">
                Includes airport parking fee and multi-stop drop buffer.
              </p>
              <button
                type="button"
                onClick={onPrimaryAction}
                className="px-5 py-2.5 text-sm font-semibold text-white bg-navy-900 hover:bg-navy-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                Find Matches on This Corridor
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Active Mumbai Shared Corridors Preview (Live from PostgreSQL) */}
      <section id="corridors" className="bg-slate-50 border-y border-slate-200 py-16">
        <div className="max-w-7xl mx-auto px-6">
          <div className="flex flex-wrap items-end justify-between gap-4 mb-8">
            <div>
              <h2 className="text-2xl lg:text-3xl font-bold text-navy-900 tracking-tight">
                Active Shared Pools Departing Mumbai Airport
              </h2>
              <p className="text-sm text-slate-600 mt-1.5">
                Live corridor groups currently forming at CSMIA T2 and T1. Sign in to match your flight and reserve a seat.
              </p>
            </div>
            <button
              type="button"
              onClick={onPrimaryAction}
              className="text-sm font-semibold text-sky-700 hover:text-navy-900 inline-flex items-center gap-1.5 cursor-pointer"
            >
              <span>Search your flight</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-5">
            {publicCorridors.map((c) => {
              const pickupStr = new Date(c.estimatedPickupTime).toLocaleTimeString('en-IN', {
                hour: '2-digit',
                minute: '2-digit',
              });
              return (
                <div
                  key={c.id}
                  className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between hover:border-sky-400 transition-colors"
                >
                  <div>
                    <div className="flex items-center justify-between text-xs text-slate-500 font-mono">
                      <span>{c.airportCode} {c.terminal}</span>
                      <span>{c.flightNumbers}</span>
                    </div>
                    <h3 className="text-base font-bold text-navy-900 mt-2 leading-snug">
                      {c.corridorName}
                    </h3>
                    <p className="text-xs text-slate-500 mt-2">
                      Pickup ~{pickupStr} · {c.occupiedSeats}/{c.maxSeats} seats filled
                    </p>
                  </div>

                  <div className="mt-5 pt-4 border-t border-slate-100 flex items-center justify-between">
                    <div>
                      <p className="text-[11px] text-slate-500">Est. if you join</p>
                      <p className="text-lg font-bold font-mono tabular-nums text-navy-900">
                        ₹{c.estimatedPerSeatInr}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={onPrimaryAction}
                      className="px-3.5 py-2 text-xs font-semibold text-sky-700 bg-sky-50 hover:bg-sky-100 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      Join Pool
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Safety, Verification & Driver Partner Showcase */}
      <section id="safety" className="max-w-7xl mx-auto px-6 py-16 lg:py-20">
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-12 items-center">
          <div className="lg:col-span-6 space-y-6">
            <p className="text-xs font-mono text-sky-600 font-semibold">TRUST & VERIFICATION</p>
            <h2 className="text-3xl font-bold text-navy-900 tracking-tight">
              Verified co-passengers, privacy-first trip sharing, and higher driver earnings
            </h2>
            <p className="text-sm text-slate-600 leading-relaxed">
              Every FLYPOOL trip is structured around verified airport arrivals and controlled privacy boundaries. Phone numbers and personal documents are never exposed to co-passengers or unauthorized users.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-5 pt-2">
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-navy-900 font-semibold text-sm">
                  <CheckCircle2 className="w-4 h-4 text-sky-600 shrink-0" />
                  <span>Identity & Flight PNR Workflow</span>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Travellers verify government ID and boarding PNR (simulated verification workflow in MVP) before receiving a verified badge.
                </p>
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-navy-900 font-semibold text-sm">
                  <ShieldCheck className="w-4 h-4 text-sky-600 shrink-0" />
                  <span>Emergency SOS & Trusted Contacts</span>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  One-tap SOS escalates to the Admin Safety Desk while sanitized live tracking links keep family informed.
                </p>
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-navy-900 font-semibold text-sm">
                  <IndianRupee className="w-4 h-4 text-sky-600 shrink-0" />
                  <span>Guaranteed Full-Cab Payouts</span>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Drivers earn the complete corridor fare minus a transparent configurable commission, eliminating empty airport deadhead waits.
                </p>
              </div>
              <div className="space-y-1.5">
                <div className="flex items-center gap-2 text-navy-900 font-semibold text-sm">
                  <Users className="w-4 h-4 text-sky-600 shrink-0" />
                  <span>Verified Fleet Documentation</span>
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">
                  Admin console audits commercial driving licences, vehicle RC, insurance validity, and police clearance checks.
                </p>
              </div>
            </div>

            <div className="pt-2">
              <button
                type="button"
                onClick={onBecomeDriver}
                className="inline-flex items-center gap-2 px-5 py-2.5 text-sm font-semibold text-white bg-navy-900 hover:bg-navy-800 rounded-lg transition-colors cursor-pointer"
              >
                <span>Register as a FLYPOOL Driver Partner</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
              <img
                src="/src/assets/images/driver_partner_fleet_1796492056592.jpg"
                alt="FLYPOOL pearl white executive airport sedan along a modern Mumbai Powai business boulevard"
                referrerPolicy="no-referrer"
                className="w-full h-[360px] object-cover"
              />
              <div className="p-5 bg-white border-t border-slate-200 flex items-center justify-between gap-4">
                <div>
                  <p className="text-sm font-bold text-navy-900">
                    Executive Sedan, EV & 6-Seater Airport Fleet
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Ample check-in luggage capacity calibrated for airport travellers
                  </p>
                </div>
                <Clock className="w-5 h-5 text-sky-600 shrink-0" />
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* FAQ Section */}
      <section id="faq" className="bg-slate-50 border-t border-slate-200 py-16">
        <div className="max-w-4xl mx-auto px-6">
          <h2 className="text-2xl lg:text-3xl font-bold text-navy-900 tracking-tight">
            Frequently Asked Questions
          </h2>
          <div className="mt-8 divide-y divide-slate-200 border-y border-slate-200 bg-white rounded-xl overflow-hidden">
            {FAQS.map((item, idx) => {
              const isOpen = openFaq === idx;
              return (
                <div key={item.q}>
                  <button
                    type="button"
                    onClick={() => setOpenFaq(isOpen ? null : idx)}
                    className="w-full px-6 py-4 text-left flex items-center justify-between gap-4 hover:bg-slate-50 transition-colors cursor-pointer"
                    aria-expanded={isOpen}
                  >
                    <span className="text-sm font-semibold text-navy-900">{item.q}</span>
                    <ChevronDown
                      className={`w-4 h-4 text-slate-500 shrink-0 transition-transform ${
                        isOpen ? 'rotate-180' : ''
                      }`}
                    />
                  </button>
                  {isOpen && (
                    <div className="px-6 pb-5 text-sm text-slate-600 leading-relaxed">
                      {item.a}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* Footer */}
      <footer className="bg-navy-950 text-slate-300 py-12">
        <div className="max-w-7xl mx-auto px-6 flex flex-col md:flex-row items-start md:items-center justify-between gap-8">
          <div className="space-y-2 max-w-md">
            <BrandLogo inverted size="sm" />
            <p className="text-xs text-slate-400 leading-relaxed">
              Land Together. Ride Together. Pay Less. Flight-based airport ride-sharing MVP serving Mumbai CSMIA, Delhi IGI, Bengaluru KIA, and Hyderabad RGIA.
            </p>
            <p className="text-[11px] text-slate-500">
              Demo MVP notice: Flight PNR verification, government ID verification, and UPI payments are simulated workflows. Maps and autocomplete powered by Google Maps Platform subject to Google Maps End User Terms & Privacy Policy.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-6 text-xs text-slate-400">
            <a href="#how-it-works" className="hover:text-white transition-colors">
              How It Works
            </a>
            <a href="#calculator" className="hover:text-white transition-colors">
              Fare Calculator
            </a>
            <a href="#safety" className="hover:text-white transition-colors">
              Safety Policy
            </a>
            <button
              type="button"
              onClick={onPrimaryAction}
              className="text-sky-400 hover:text-sky-300 font-semibold cursor-pointer"
            >
              Launch Platform
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
