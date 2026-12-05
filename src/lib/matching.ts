import { getAirportByCode } from './airports.ts';

export type SplitMethod = 'equal' | 'distance';
export type VehicleTier = 'sedan' | 'suv' | 'ev_sedan';

export interface MatchingConfig {
  commissionPct: number;
  maxDetourRatio: number;
  maxWaitMinutes: number;
  maxArrivalWindowMins: number;
  baseAirportFareInr: number;
  perKmRateInr: number;
}

export const DEFAULT_MATCHING_CONFIG: MatchingConfig = {
  commissionPct: 12,
  maxDetourRatio: 0.38,
  maxWaitMinutes: 40,
  maxArrivalWindowMins: 45,
  baseAirportFareInr: 180,
  perKmRateInr: 24,
};

export interface GeoPoint {
  lat: number;
  lng: number;
}

export interface SearchPassengerInput {
  airportCode: string;
  terminal: string;
  flightNumber: string;
  arrivalTime: Date;
  baggageMinutes: number;
  destinationName: string;
  destinationArea: string;
  destinationLat: number;
  destinationLng: number;
  passengerCount: number;
  maxWaitMinutes: number;
  splitPreference: SplitMethod;
}

export interface ExistingGroupPassenger {
  id: number;
  userId: number;
  displayName: string;
  verified: boolean;
  ratingAvg: number;
  flightNumber: string;
  destinationName: string;
  destinationArea: string;
  destinationLat: number;
  destinationLng: number;
  passengerCount: number;
  directDistanceKm: number;
}

export interface CandidateRideGroup {
  id: number;
  groupCode: string;
  airportCode: string;
  terminal: string;
  flightNumbers: string;
  corridorName: string;
  pickupZone: string;
  estimatedPickupTime: Date;
  maxSeats: number;
  occupiedSeats: number;
  totalFareInr: number;
  splitMethod: string;
  status: string;
  driverName?: string | null;
  driverRating?: number | null;
  vehicleModel?: string | null;
  vehicleReg?: string | null;
  vehicleType?: string | null;
}

export interface OrderedStop {
  label: string;
  area: string;
  lat: number;
  lng: number;
  distanceFromAirportKm: number;
  isNewPassenger?: boolean;
}

export interface FareSplitItem {
  key: string;
  label: string;
  seats: number;
  directDistanceKm: number;
  soloFareEstimateInr: number;
  sharedFareInr: number;
  savingsInr: number;
  savingsPct: number;
}

export interface MatchEvaluationResult {
  groupId: number;
  groupCode: string;
  corridorName: string;
  terminal: string;
  pickupZone: string;
  flightNumbers: string;
  sameFlight: boolean;
  compatible: boolean;
  compatibilityScore: number;
  routeOverlapPct: number;
  addedDetourKm: number;
  extraTravelMins: number;
  estimatedWaitMins: number;
  estimatedPickupTime: string;
  currentPassengersCount: number;
  availableSeats: number;
  maxSeats: number;
  totalRouteDistanceKm: number;
  totalRouteDurationMins: number;
  totalGroupFareInr: number;
  equalSplitFareInr: number;
  distanceSplitFareInr: number;
  selectedSplitFareInr: number;
  soloFareEstimateInr: number;
  estimatedSavingsInr: number;
  savingsPct: number;
  platformCommissionInr: number;
  driverEarningsInr: number;
  splitMethod: SplitMethod;
  orderedStops: OrderedStop[];
  coPassengers: Array<{
    displayName: string;
    verified: boolean;
    ratingAvg: number;
    flightNumber: string;
    destinationArea: string;
    passengerCount: number;
  }>;
  driverSummary: {
    assigned: boolean;
    name: string | null;
    rating: number | null;
    vehicleModel: string | null;
    vehicleReg: string | null;
  };
  matchReasons: string[];
  rejectionReason?: string;
}

const URBAN_ROAD_FACTOR = 1.28;
const AVG_CITY_SPEED_KMPH = 28;

function toRad(deg: number): number {
  return (deg * Math.PI) / 180;
}

export function haversineKm(a: GeoPoint, b: GeoPoint): number {
  const R = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const sinLat = Math.sin(dLat / 2);
  const sinLng = Math.sin(dLng / 2);
  const h =
    sinLat * sinLat +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * sinLng * sinLng;
  return 2 * R * Math.atan2(Math.sqrt(h), Math.sqrt(1 - h));
}

export function estimateRoadKm(a: GeoPoint, b: GeoPoint): number {
  return Number((haversineKm(a, b) * URBAN_ROAD_FACTOR).toFixed(1));
}

export function estimateTravelMinutes(roadKm: number): number {
  return Math.max(10, Math.round((roadKm / AVG_CITY_SPEED_KMPH) * 60 + 6));
}

export function bearingDegrees(from: GeoPoint, to: GeoPoint): number {
  const lat1 = toRad(from.lat);
  const lat2 = toRad(to.lat);
  const dLng = toRad(to.lng - from.lng);
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  return ((Math.atan2(y, x) * 180) / Math.PI + 360) % 360;
}

export function angularDifferenceDeg(a: number, b: number): number {
  const diff = Math.abs(a - b) % 360;
  return diff > 180 ? 360 - diff : diff;
}

export function calculateCabFareInr(
  roadKm: number,
  vehicleTier: VehicleTier = 'sedan',
  config: MatchingConfig = DEFAULT_MATCHING_CONFIG,
  extraStops = 0
): number {
  const durationMins = estimateTravelMinutes(roadKm);
  const tierMultiplier = vehicleTier === 'suv' ? 1.24 : vehicleTier === 'ev_sedan' ? 0.94 : 1.0;
  const base = Math.round(config.baseAirportFareInr * tierMultiplier);
  const distanceCost = roadKm * config.perKmRateInr * tierMultiplier;
  const timeCost = durationMins * 2.2;
  const stopFee = extraStops * 35;
  const raw = base + distanceCost + timeCost + stopFee;
  const minFare = vehicleTier === 'suv' ? 560 : 400;
  return Math.max(minFare, Math.round(raw / 10) * 10);
}

export function calculateFareSplits(params: {
  totalGroupFareInr: number;
  commissionPct: number;
  splitMethod: SplitMethod;
  participants: Array<{
    key: string;
    label: string;
    seats: number;
    directDistanceKm: number;
    soloFareEstimateInr: number;
  }>;
}) {
  const { totalGroupFareInr, commissionPct, splitMethod, participants } = params;
  const totalSeats = participants.reduce((acc, p) => acc + p.seats, 0) || 1;
  const totalWeightedDist =
    participants.reduce((acc, p) => acc + Math.max(p.directDistanceKm, 4) * p.seats, 0) || 1;

  const items: FareSplitItem[] = participants.map((p) => {
    let rawShare: number;
    if (splitMethod === 'distance') {
      const weight = (Math.max(p.directDistanceKm, 4) * p.seats) / totalWeightedDist;
      rawShare = totalGroupFareInr * weight;
    } else {
      rawShare = (totalGroupFareInr * p.seats) / totalSeats;
    }
    const sharedFareInr = Math.max(120, Math.round(rawShare / 5) * 5);
    const soloTotal = p.soloFareEstimateInr;
    const savingsInr = Math.max(0, soloTotal - sharedFareInr);
    const savingsPct = soloTotal > 0 ? Math.round((savingsInr / soloTotal) * 100) : 0;

    return {
      key: p.key,
      label: p.label,
      seats: p.seats,
      directDistanceKm: Number(p.directDistanceKm.toFixed(1)),
      soloFareEstimateInr: soloTotal,
      sharedFareInr,
      savingsInr,
      savingsPct,
    };
  });

  const platformCommissionInr = Math.round((totalGroupFareInr * commissionPct) / 100);
  const driverEarningsInr = totalGroupFareInr - platformCommissionInr;

  return {
    totalGroupFareInr,
    platformCommissionPct: commissionPct,
    platformCommissionInr,
    driverEarningsInr,
    items,
  };
}

export function normalizeFlightNumber(flight: string): string {
  return flight.replace(/\s+/g, ' ').trim().toUpperCase();
}

export function evaluateGroupMatch(
  input: SearchPassengerInput,
  group: CandidateRideGroup,
  existingPassengers: ExistingGroupPassenger[],
  config: MatchingConfig = DEFAULT_MATCHING_CONFIG
): MatchEvaluationResult {
  const airport = getAirportByCode(input.airportCode);
  const airportPt: GeoPoint = { lat: airport.lat, lng: airport.lng };
  const paxPt: GeoPoint = { lat: input.destinationLat, lng: input.destinationLng };

  const directKm = Math.max(4, estimateRoadKm(airportPt, paxPt));
  const soloFareEstimateInr = calculateCabFareInr(directKm, 'sedan', config, 0);

  const availableSeats = Math.max(0, group.maxSeats - group.occupiedSeats);
  const normalizedInputFlight = normalizeFlightNumber(input.flightNumber);
  const groupFlightTokens = group.flightNumbers
    .split(',')
    .map((f) => normalizeFlightNumber(f));
  const sameFlight = groupFlightTokens.includes(normalizedInputFlight);

  // Ready time = flight arrival + baggage collection
  const paxReadyMs = input.arrivalTime.getTime() + input.baggageMinutes * 60_000;
  const groupPickupMs = group.estimatedPickupTime.getTime();
  const diffMins = Math.round((groupPickupMs - paxReadyMs) / 60_000);
  const estimatedWaitMins = Math.abs(diffMins);

  // Build ordered stops from Airport outward
  const existingStops: OrderedStop[] = existingPassengers.map((p) => ({
    label: p.destinationName,
    area: p.destinationArea,
    lat: p.destinationLat,
    lng: p.destinationLng,
    distanceFromAirportKm: estimateRoadKm(airportPt, {
      lat: p.destinationLat,
      lng: p.destinationLng,
    }),
  }));

  const newStop: OrderedStop = {
    label: input.destinationName,
    area: input.destinationArea,
    lat: input.destinationLat,
    lng: input.destinationLng,
    distanceFromAirportKm: directKm,
    isNewPassenger: true,
  };

  // Existing route distance (airport -> ordered existing stops)
  const sortedExisting = [...existingStops].sort(
    (a, b) => a.distanceFromAirportKm - b.distanceFromAirportKm
  );
  let existingRouteKm = 0;
  let cursor = airportPt;
  for (const s of sortedExisting) {
    existingRouteKm += estimateRoadKm(cursor, s);
    cursor = s;
  }

  // Combined route distance (airport -> ordered combined stops)
  const combinedStops = [...existingStops, newStop].sort(
    (a, b) => a.distanceFromAirportKm - b.distanceFromAirportKm
  );

  let combinedRouteKm = 0;
  let kmToNewPassenger = 0;
  cursor = airportPt;
  for (const s of combinedStops) {
    const legKm = estimateRoadKm(cursor, s);
    combinedRouteKm += legKm;
    if (s.isNewPassenger) {
      kmToNewPassenger = combinedRouteKm;
    }
    cursor = s;
  }

  // Directional alignment against farthest existing destination
  const anchorStop = sortedExisting[sortedExisting.length - 1] || newStop;
  const bearingGroup = bearingDegrees(airportPt, anchorStop);
  const bearingPax = bearingDegrees(airportPt, paxPt);
  const angleDelta = angularDifferenceDeg(bearingGroup, bearingPax);

  // Detour math (not just straight-line proximity!)
  const paxDetourKm = Math.max(0, Number((kmToNewPassenger - directKm).toFixed(1)));
  const groupAddedKm = Math.max(
    0,
    Number((combinedRouteKm - Math.max(existingRouteKm, directKm)).toFixed(1))
  );
  const detourRatio = paxDetourKm / Math.max(directKm, 5);
  const extraTravelMins = Math.round((paxDetourKm / AVG_CITY_SPEED_KMPH) * 60 + existingStops.length * 2);

  // Route overlap percentage
  const overlapBase = existingRouteKm + directKm;
  const savedRoadKm = Math.max(0, overlapBase - combinedRouteKm);
  const routeOverlapPct = Math.min(
    98,
    Math.max(0, Math.round((savedRoadKm / Math.max(Math.min(existingRouteKm, directKm), 4)) * 100))
  );

  // Compute fare for combined route
  const vehicleTier: VehicleTier =
    group.vehicleType === 'suv'
      ? 'suv'
      : group.vehicleType === 'ev_sedan'
      ? 'ev_sedan'
      : 'sedan';
  const totalGroupFareInr = calculateCabFareInr(
    combinedRouteKm,
    vehicleTier,
    config,
    Math.max(0, combinedStops.length - 1)
  );

  const participants = [
    ...existingPassengers.map((p) => ({
      key: `existing-${p.id}`,
      label: p.displayName,
      seats: p.passengerCount,
      directDistanceKm: p.directDistanceKm || estimateRoadKm(airportPt, { lat: p.destinationLat, lng: p.destinationLng }),
      soloFareEstimateInr: calculateCabFareInr(
        p.directDistanceKm || estimateRoadKm(airportPt, { lat: p.destinationLat, lng: p.destinationLng }),
        'sedan',
        config
      ),
    })),
    {
      key: 'new-passenger',
      label: 'You',
      seats: input.passengerCount,
      directDistanceKm: directKm,
      soloFareEstimateInr,
    },
  ];

  const equalSplit = calculateFareSplits({
    totalGroupFareInr,
    commissionPct: config.commissionPct,
    splitMethod: 'equal',
    participants,
  });
  const distanceSplit = calculateFareSplits({
    totalGroupFareInr,
    commissionPct: config.commissionPct,
    splitMethod: 'distance',
    participants,
  });

  const equalMe = equalSplit.items.find((i) => i.key === 'new-passenger')!;
  const distanceMe = distanceSplit.items.find((i) => i.key === 'new-passenger')!;
  const activeSplitMethod: SplitMethod =
    input.splitPreference === 'distance' ? 'distance' : 'equal';
  const chosenMe = activeSplitMethod === 'distance' ? distanceMe : equalMe;

  // Hard compatibility gates
  let compatible = true;
  let rejectionReason: string | undefined;

  if (group.airportCode.toUpperCase() !== input.airportCode.toUpperCase()) {
    compatible = false;
    rejectionReason = 'Different arrival airport';
  } else if (availableSeats < input.passengerCount) {
    compatible = false;
    rejectionReason = 'Insufficient available vehicle seats';
  } else if (estimatedWaitMins > Math.min(input.maxWaitMinutes, config.maxWaitMinutes)) {
    compatible = false;
    rejectionReason = `Wait window (${estimatedWaitMins} min) exceeds your ${input.maxWaitMinutes} min limit`;
  } else if (angleDelta > 55 && haversineKm(anchorStop, paxPt) > 6) {
    compatible = false;
    rejectionReason = `Opposite highway corridor (${Math.round(angleDelta)}° divergence)`;
  } else if (detourRatio > config.maxDetourRatio) {
    compatible = false;
    rejectionReason = `Added route detour (+${paxDetourKm} km) exceeds threshold`;
  }

  // Weighted compatibility score (0 - 100)
  const flightScore = sameFlight
    ? 25
    : Math.max(0, Math.round(20 * (1 - estimatedWaitMins / Math.max(config.maxArrivalWindowMins, 1))));
  const waitScore = Math.max(
    0,
    Math.round(15 * (1 - estimatedWaitMins / Math.max(input.maxWaitMinutes + 10, 1)))
  );
  const bearingScore = Math.max(0, Math.round(20 * (1 - Math.min(angleDelta, 60) / 60)));
  const overlapScore = Math.round((routeOverlapPct / 100) * 30);
  const seatScore = availableSeats >= input.passengerCount ? 10 : 0;

  const compatibilityScore = compatible
    ? Math.min(99, flightScore + waitScore + bearingScore + overlapScore + seatScore)
    : Math.min(45, Math.round((bearingScore + overlapScore) * 0.6));

  const matchReasons: string[] = [];
  if (sameFlight) {
    matchReasons.push(`Same flight (${normalizedInputFlight}) arriving at ${group.terminal}`);
  } else {
    matchReasons.push(`Aligned arrival bank at ${group.terminal} (${estimatedWaitMins} min sync)`);
  }
  matchReasons.push(`${routeOverlapPct}% corridor overlap along ${group.corridorName.split('·')[0].trim()}`);
  matchReasons.push(
    paxDetourKm <= 2.5
      ? `Minimal detour (+${extraTravelMins} min)`
      : `+${paxDetourKm} km / +${extraTravelMins} min shared drop detour`
  );
  if (chosenMe.savingsPct >= 20) {
    matchReasons.push(`Saves ₹${chosenMe.savingsInr} (${chosenMe.savingsPct}% vs solo airport cab)`);
  }

  return {
    groupId: group.id,
    groupCode: group.groupCode,
    corridorName: group.corridorName,
    terminal: group.terminal,
    pickupZone: group.pickupZone,
    flightNumbers: group.flightNumbers,
    sameFlight,
    compatible,
    compatibilityScore,
    routeOverlapPct,
    addedDetourKm: groupAddedKm,
    extraTravelMins,
    estimatedWaitMins,
    estimatedPickupTime: group.estimatedPickupTime.toISOString(),
    currentPassengersCount: group.occupiedSeats,
    availableSeats,
    maxSeats: group.maxSeats,
    totalRouteDistanceKm: Number(combinedRouteKm.toFixed(1)),
    totalRouteDurationMins: estimateTravelMinutes(combinedRouteKm) + combinedStops.length * 3,
    totalGroupFareInr,
    equalSplitFareInr: equalMe.sharedFareInr,
    distanceSplitFareInr: distanceMe.sharedFareInr,
    selectedSplitFareInr: chosenMe.sharedFareInr,
    soloFareEstimateInr,
    estimatedSavingsInr: chosenMe.savingsInr,
    savingsPct: chosenMe.savingsPct,
    platformCommissionInr: equalSplit.platformCommissionInr,
    driverEarningsInr: equalSplit.driverEarningsInr,
    splitMethod: activeSplitMethod,
    orderedStops: combinedStops,
    coPassengers: existingPassengers.map((p) => ({
      displayName: p.displayName,
      verified: p.verified,
      ratingAvg: p.ratingAvg,
      flightNumber: p.flightNumber,
      destinationArea: p.destinationArea,
      passengerCount: p.passengerCount,
    })),
    driverSummary: {
      assigned: Boolean(group.driverName),
      name: group.driverName || null,
      rating: group.driverRating || null,
      vehicleModel: group.vehicleModel || null,
      vehicleReg: group.vehicleReg || null,
    },
    matchReasons,
    rejectionReason,
  };
}
