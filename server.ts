import 'dotenv/config';
import crypto from 'crypto';
import express from 'express';
import path from 'path';
import { fileURLToPath } from 'url';
import { createServer as createViteServer } from 'vite';
import { GoogleGenAI } from '@google/genai';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { db } from './src/db/index.ts';
import {
  bookings,
  driverProfiles,
  emergencyContacts,
  flights,
  notifications,
  passengerProfiles,
  payments,
  platformConfig,
  reviews,
  rideGroups,
  ridePassengers,
  rideRequests,
  safetyReports,
  users,
  vehicles,
} from './src/db/schema.ts';
import { AuthRequest, requireAdmin, requireAuth } from './src/middleware/auth.ts';
import { getAirportByCode } from './src/lib/airports.ts';
import {
  calculateCabFareInr,
  calculateFareSplits,
  DEFAULT_MATCHING_CONFIG,
  estimateRoadKm,
  estimateTravelMinutes,
  evaluateGroupMatch,
  MatchingConfig,
  normalizeFlightNumber,
  SplitMethod,
} from './src/lib/matching.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;

function formatSafeDisplayName(fullName: string): string {
  const parts = fullName.trim().split(/\s+/);
  if (parts.length <= 1) return parts[0] || 'Traveller';
  return `${parts[0]} ${parts[parts.length - 1][0]}.`;
}

function generateRef(prefix: string): string {
  return `${prefix}-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

async function getActiveConfig(): Promise<MatchingConfig> {
  try {
    const rows = await db.select().from(platformConfig).limit(1);
    if (rows.length > 0) {
      const c = rows[0];
      return {
        commissionPct: c.commissionPct,
        maxDetourRatio: c.maxDetourRatio,
        maxWaitMinutes: c.maxWaitMinutes,
        maxArrivalWindowMins: c.maxArrivalWindowMins,
        baseAirportFareInr: c.baseAirportFareInr,
        perKmRateInr: c.perKmRateInr,
      };
    }
    return DEFAULT_MATCHING_CONFIG;
  } catch (error) {
    console.error('Failed to read platform config:', error);
    return DEFAULT_MATCHING_CONFIG;
  }
}

async function recalculateGroupFares(groupId: number, splitMethodOverride?: SplitMethod) {
  const config = await getActiveConfig();
  const groupRows = await db
    .select()
    .from(rideGroups)
    .where(eq(rideGroups.id, groupId))
    .limit(1);
  if (groupRows.length === 0) return null;
  const group = groupRows[0];

  const activePax = await db
    .select({
      rp: ridePassengers,
      userName: users.fullName,
    })
    .from(ridePassengers)
    .innerJoin(users, eq(ridePassengers.userId, users.id))
    .where(
      and(
        eq(ridePassengers.rideGroupId, groupId),
        inArray(ridePassengers.boardingStatus, ['confirmed', 'boarded', 'dropped'])
      )
    );

  if (activePax.length === 0) return group;

  const airport = getAirportByCode(group.airportCode);
  const airportPt = { lat: airport.lat, lng: airport.lng };

  const sorted = [...activePax].sort((a, b) => {
    const da = estimateRoadKm(airportPt, {
      lat: a.rp.destinationLat,
      lng: a.rp.destinationLng,
    });
    const dbDist = estimateRoadKm(airportPt, {
      lat: b.rp.destinationLat,
      lng: b.rp.destinationLng,
    });
    return da - dbDist;
  });

  let routeKm = 0;
  let cursor = airportPt;
  for (let i = 0; i < sorted.length; i++) {
    const stop = sorted[i].rp;
    routeKm += estimateRoadKm(cursor, { lat: stop.destinationLat, lng: stop.destinationLng });
    cursor = { lat: stop.destinationLat, lng: stop.destinationLng };
    await db
      .update(ridePassengers)
      .set({ dropOrder: i + 1 })
      .where(eq(ridePassengers.id, stop.id));
  }

  const totalSeats = sorted.reduce((acc, row) => acc + row.rp.passengerCount, 0);
  const vehicleRows = group.vehicleId
    ? await db.select().from(vehicles).where(eq(vehicles.id, group.vehicleId)).limit(1)
    : [];
  const tier =
    vehicleRows[0]?.vehicleType === 'suv'
      ? 'suv'
      : vehicleRows[0]?.vehicleType === 'ev_sedan'
      ? 'ev_sedan'
      : 'sedan';

  const totalGroupFareInr = calculateCabFareInr(
    routeKm,
    tier,
    config,
    Math.max(0, sorted.length - 1)
  );
  const activeSplit: SplitMethod =
    splitMethodOverride || (group.splitMethod === 'distance' ? 'distance' : 'equal');

  const splitResult = calculateFareSplits({
    totalGroupFareInr,
    commissionPct: config.commissionPct,
    splitMethod: activeSplit,
    participants: sorted.map((row) => ({
      key: String(row.rp.id),
      label: row.userName,
      seats: row.rp.passengerCount,
      directDistanceKm: row.rp.directDistanceKm,
      soloFareEstimateInr: row.rp.soloFareEstimateInr,
    })),
  });

  const uniqueAreas = Array.from(new Set(sorted.map((s) => s.rp.destinationArea)));
  const uniqueFlights = Array.from(
    new Set(sorted.map((s) => normalizeFlightNumber(s.rp.flightNumber)))
  );
  const corridorPrefix = group.corridorName.includes('·')
    ? group.corridorName.split('·')[0].trim()
    : `${airport.city} Shared Corridor`;
  const updatedCorridorName = `${corridorPrefix} · ${uniqueAreas.join(' → ')}`;

  const [updatedGroup] = await db
    .update(rideGroups)
    .set({
      occupiedSeats: totalSeats,
      totalFareInr: totalGroupFareInr,
      platformCommissionPct: config.commissionPct,
      driverEarningsInr: splitResult.driverEarningsInr,
      splitMethod: activeSplit,
      routeDistanceKm: Number(routeKm.toFixed(1)),
      routeDurationMins: estimateTravelMinutes(routeKm) + sorted.length * 3,
      flightNumbers: uniqueFlights.join(', '),
      corridorName: updatedCorridorName,
    })
    .where(eq(rideGroups.id, groupId))
    .returning();

  for (const item of splitResult.items) {
    const rpId = Number(item.key);
    const paxRow = sorted.find((s) => s.rp.id === rpId);
    if (!paxRow) continue;
    await db
      .update(ridePassengers)
      .set({
        sharedFareInr: item.sharedFareInr,
        savingsInr: item.savingsInr,
      })
      .where(eq(ridePassengers.id, rpId));

    const commissionShare = Math.round((item.sharedFareInr * config.commissionPct) / 100);
    await db
      .update(bookings)
      .set({
        fareAmountInr: item.sharedFareInr,
        savingsInr: item.savingsInr,
        commissionInr: commissionShare,
        splitMethod: activeSplit,
      })
      .where(
        and(
          eq(bookings.rideGroupId, groupId),
          eq(bookings.userId, paxRow.rp.userId),
          inArray(bookings.status, ['confirmed', 'driver_assigned', 'in_progress'])
        )
      );
  }

  return updatedGroup;
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '1mb' }));

  // =========================================================================
  // PUBLIC ROUTES (No private PII exposed)
  // =========================================================================
  app.get('/api/public/flights', async (_req, res) => {
    try {
      const flightList = await db
        .select()
        .from(flights)
        .orderBy(flights.scheduledArrival)
        .limit(12);
      res.json({ flights: flightList });
    } catch (error) {
      console.error('Failed to fetch flights:', error);
      res.status(500).json({ error: 'Unable to load flight schedules right now.' });
    }
  });

  app.get('/api/public/config', async (_req, res) => {
    const config = await getActiveConfig();
    res.json({ config });
  });

  app.get('/api/public/corridors', async (_req, res) => {
    try {
      const groups = await db
        .select()
        .from(rideGroups)
        .where(inArray(rideGroups.status, ['forming', 'driver_assigned', 'driver_arriving']))
        .orderBy(rideGroups.estimatedPickupTime)
        .limit(6);

      const safeGroups = groups.map((g) => ({
        id: g.id,
        groupCode: g.groupCode,
        airportCode: g.airportCode,
        terminal: g.terminal,
        flightNumbers: g.flightNumbers,
        corridorName: g.corridorName,
        pickupZone: g.pickupZone,
        estimatedPickupTime: g.estimatedPickupTime,
        occupiedSeats: g.occupiedSeats,
        maxSeats: g.maxSeats,
        totalFareInr: g.totalFareInr,
        estimatedPerSeatInr: Math.round(g.totalFareInr / Math.max(g.occupiedSeats + 1, 2)),
        routeOverlapScore: g.routeOverlapScore,
        status: g.status,
      }));
      res.json({ corridors: safeGroups });
    } catch (error) {
      console.error('Failed to fetch public corridors:', error);
      res.status(500).json({ error: 'Unable to load active airport corridors.' });
    }
  });

  app.get('/api/public/track/:shareToken', async (req, res) => {
    try {
      const token = String(req.params.shareToken || '').trim();
      if (!token || token.length > 80) {
        return res.status(400).json({ error: 'Invalid trip share token.' });
      }
      const bookingRows = await db
        .select()
        .from(bookings)
        .where(eq(bookings.shareToken, token))
        .limit(1);
      if (bookingRows.length === 0) {
        return res.status(404).json({ error: 'Shared trip link not found or expired.' });
      }
      const booking = bookingRows[0];
      const [group] = await db
        .select()
        .from(rideGroups)
        .where(eq(rideGroups.id, booking.rideGroupId))
        .limit(1);
      if (!group) {
        return res.status(404).json({ error: 'Ride group unavailable.' });
      }

      const [traveller] = await db
        .select({ fullName: users.fullName })
        .from(users)
        .where(eq(users.id, booking.userId))
        .limit(1);

      let driverSummary: { firstName: string; vehicleModel: string; vehicleReg: string } | null =
        null;
      if (group.driverId && group.vehicleId) {
        const drvRows = await db
          .select({ fullName: users.fullName })
          .from(driverProfiles)
          .innerJoin(users, eq(driverProfiles.userId, users.id))
          .where(eq(driverProfiles.id, group.driverId))
          .limit(1);
        const vehRows = await db
          .select()
          .from(vehicles)
          .where(eq(vehicles.id, group.vehicleId))
          .limit(1);
        if (drvRows[0] && vehRows[0]) {
          driverSummary = {
            firstName: drvRows[0].fullName.split(' ')[0],
            vehicleModel: vehRows[0].makeModel,
            vehicleReg: vehRows[0].registrationNumber,
          };
        }
      }

      const stops = await db
        .select({
          area: ridePassengers.destinationArea,
          lat: ridePassengers.destinationLat,
          lng: ridePassengers.destinationLng,
          dropOrder: ridePassengers.dropOrder,
        })
        .from(ridePassengers)
        .where(eq(ridePassengers.rideGroupId, group.id))
        .orderBy(ridePassengers.dropOrder);

      // Privacy-preserving public view: NO phone numbers, emails, or personal docs
      res.json({
        trip: {
          bookingRef: booking.bookingRef,
          travellerFirstName: traveller?.fullName.split(' ')[0] || 'Traveller',
          airportCode: group.airportCode,
          terminal: group.terminal,
          pickupZone: group.pickupZone,
          corridorName: group.corridorName,
          status: group.status,
          sosTriggered: booking.sosTriggered,
          estimatedPickupTime: group.estimatedPickupTime,
          routeDurationMins: group.routeDurationMins,
          currentLat: group.currentLat,
          currentLng: group.currentLng,
          driver: driverSummary,
          stops,
        },
      });
    } catch (error) {
      console.error('Public tracking error:', error);
      res.status(500).json({ error: 'Unable to load shared trip status.' });
    }
  });

  // =========================================================================
  // AUTHENTICATED USER PROFILE & SAFETY ROUTES
  // =========================================================================
  app.get('/api/me', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      const [paxProfile] = await db
        .select()
        .from(passengerProfiles)
        .where(eq(passengerProfiles.userId, user.id))
        .limit(1);
      const [drvProfile] = await db
        .select()
        .from(driverProfiles)
        .where(eq(driverProfiles.userId, user.id))
        .limit(1);
      const drvVehicles = drvProfile
        ? await db.select().from(vehicles).where(eq(vehicles.driverId, drvProfile.id))
        : [];
      const contacts = await db
        .select()
        .from(emergencyContacts)
        .where(eq(emergencyContacts.userId, user.id))
        .orderBy(desc(emergencyContacts.createdAt));
      const userNotifications = await db
        .select()
        .from(notifications)
        .where(eq(notifications.userId, user.id))
        .orderBy(desc(notifications.createdAt))
        .limit(12);

      res.json({
        user,
        passengerProfile: paxProfile || null,
        driverProfile: drvProfile || null,
        vehicles: drvVehicles,
        emergencyContacts: contacts,
        notifications: userNotifications,
      });
    } catch (error) {
      console.error('Failed to fetch /api/me:', error);
      res.status(500).json({ error: 'Failed to load profile.' });
    }
  });

  app.put('/api/me/profile', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      const {
        fullName,
        phone,
        privacySharePhone,
        privacyLiveLocationConsent,
        preferredSplitMethod,
        maxWaitMinutes,
        preferredGenderPool,
        frequentAirport,
      } = req.body || {};

      const cleanName = typeof fullName === 'string' && fullName.trim().length >= 2
        ? fullName.trim().slice(0, 80)
        : user.fullName;
      const cleanPhone = typeof phone === 'string' ? phone.trim().slice(0, 20) : user.phone || '';

      const [updatedUser] = await db
        .update(users)
        .set({
          fullName: cleanName,
          phone: cleanPhone,
          privacySharePhone:
            typeof privacySharePhone === 'boolean' ? privacySharePhone : user.privacySharePhone,
          privacyLiveLocationConsent:
            typeof privacyLiveLocationConsent === 'boolean'
              ? privacyLiveLocationConsent
              : user.privacyLiveLocationConsent,
        })
        .where(eq(users.id, user.id))
        .returning();

      const validSplit = preferredSplitMethod === 'distance' ? 'distance' : 'equal';
      const validWait = Math.min(90, Math.max(10, Number(maxWaitMinutes) || 35));
      const validGender = preferredGenderPool === 'same_gender' ? 'same_gender' : 'any';
      const validAirport = ['BOM', 'DEL', 'BLR', 'HYD'].includes(String(frequentAirport))
        ? String(frequentAirport)
        : 'BOM';

      await db
        .insert(passengerProfiles)
        .values({
          userId: user.id,
          preferredSplitMethod: validSplit,
          maxWaitMinutes: validWait,
          preferredGenderPool: validGender,
          frequentAirport: validAirport,
        })
        .onConflictDoUpdate({
          target: passengerProfiles.userId,
          set: {
            preferredSplitMethod: validSplit,
            maxWaitMinutes: validWait,
            preferredGenderPool: validGender,
            frequentAirport: validAirport,
          },
        });

      res.json({ user: updatedUser, message: 'Profile and privacy preferences updated.' });
    } catch (error) {
      console.error('Failed to update profile:', error);
      res.status(500).json({ error: 'Unable to update profile.' });
    }
  });

  app.post('/api/me/verify-identity', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      const { govtIdType, govtIdLast4 } = req.body || {};
      const cleanType = String(govtIdType || 'Aadhaar').slice(0, 40);
      const cleanLast4 = String(govtIdLast4 || '').replace(/\D/g, '').slice(-4);
      if (cleanLast4.length !== 4) {
        return res.status(400).json({ error: 'Please enter the last 4 digits of your ID.' });
      }

      const [updated] = await db
        .update(users)
        .set({
          govtIdType: `${cleanType} (Simulated Demo)`,
          govtIdLast4: cleanLast4,
          verificationStatus: 'pending',
        })
        .where(eq(users.id, user.id))
        .returning();

      await db.insert(notifications).values({
        userId: user.id,
        title: 'Identity verification submitted',
        message: `Your simulated ${cleanType} ending in ${cleanLast4} is queued for admin review.`,
        category: 'verification',
      });

      res.json({
        user: updated,
        message: 'Simulated identity verification submitted for admin review.',
      });
    } catch (error) {
      console.error('Identity verification submit error:', error);
      res.status(500).json({ error: 'Failed to submit verification.' });
    }
  });

  app.post('/api/me/verify-flight', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      const pnr = String(req.body?.pnrReference || '')
        .toUpperCase()
        .replace(/[^A-Z0-9]/g, '')
        .slice(0, 8);
      if (pnr.length < 5) {
        return res.status(400).json({ error: 'Enter a valid 6-character PNR reference.' });
      }

      await db
        .insert(passengerProfiles)
        .values({
          userId: user.id,
          pnrReference: pnr,
          flightTicketVerified: true,
        })
        .onConflictDoUpdate({
          target: passengerProfiles.userId,
          set: {
            pnrReference: pnr,
            flightTicketVerified: true,
          },
        });

      await db.insert(notifications).values({
        userId: user.id,
        title: 'Flight PNR linked (Demo)',
        message: `Simulated boarding verification recorded for PNR ${pnr}.`,
        category: 'verification',
      });

      res.json({ pnrReference: pnr, flightTicketVerified: true });
    } catch (error) {
      console.error('Flight verification error:', error);
      res.status(500).json({ error: 'Unable to record flight verification.' });
    }
  });

  app.post('/api/me/emergency-contacts', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      const name = String(req.body?.name || '').trim().slice(0, 60);
      const relationship = String(req.body?.relationship || 'Family').trim().slice(0, 40);
      const phone = String(req.body?.phone || '').trim().slice(0, 20);
      if (!name || phone.length < 8) {
        return res.status(400).json({ error: 'Valid contact name and phone number are required.' });
      }
      const [created] = await db
        .insert(emergencyContacts)
        .values({
          userId: user.id,
          name,
          relationship,
          phone,
          notifyOnTripStart: req.body?.notifyOnTripStart !== false,
        })
        .returning();
      res.status(201).json({ contact: created });
    } catch (error) {
      console.error('Add emergency contact error:', error);
      res.status(500).json({ error: 'Unable to save emergency contact.' });
    }
  });

  app.delete('/api/me/emergency-contacts/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      const id = Number(req.params.id);
      if (!Number.isInteger(id)) return res.status(400).json({ error: 'Invalid contact ID.' });
      await db
        .delete(emergencyContacts)
        .where(and(eq(emergencyContacts.id, id), eq(emergencyContacts.userId, user.id)));
      res.json({ deleted: true });
    } catch (error) {
      console.error('Delete emergency contact error:', error);
      res.status(500).json({ error: 'Unable to delete emergency contact.' });
    }
  });

  app.put('/api/me/notifications/read', requireAuth, async (req: AuthRequest, res) => {
    try {
      await db
        .update(notifications)
        .set({ isRead: true })
        .where(eq(notifications.userId, req.dbUser!.id));
      res.json({ ok: true });
    } catch (error) {
      console.error('Mark notifications read error:', error);
      res.status(500).json({ error: 'Unable to update notifications.' });
    }
  });

  // =========================================================================
  // SMART PASSENGER MATCHING & RIDE GROUPS
  // =========================================================================
  app.post('/api/rides/search-matches', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      const body = req.body || {};
      const airportCode = String(body.airportCode || 'BOM').toUpperCase();
      const terminal = String(body.terminal || 'T2').slice(0, 20);
      const flightNumber = normalizeFlightNumber(String(body.flightNumber || '6E 5032'));
      const arrivalTime = body.arrivalTime ? new Date(body.arrivalTime) : new Date(Date.now() + 30 * 60_000);
      const baggageMinutes = Math.min(60, Math.max(5, Number(body.baggageMinutes) || 20));
      const destinationName = String(body.destinationName || '').trim().slice(0, 160);
      const destinationArea = String(body.destinationArea || destinationName.split(',')[0] || 'Thane')
        .trim()
        .slice(0, 80);
      const destinationLat = Number(body.destinationLat);
      const destinationLng = Number(body.destinationLng);
      const destinationPlaceId = String(body.destinationPlaceId || '').slice(0, 120);
      const passengerCount = Math.min(3, Math.max(1, Number(body.passengerCount) || 1));
      const maxWaitMinutes = Math.min(90, Math.max(15, Number(body.maxWaitMinutes) || 40));
      const splitPreference: SplitMethod =
        body.splitPreference === 'distance' ? 'distance' : 'equal';

      if (!destinationName || Number.isNaN(destinationLat) || Number.isNaN(destinationLng)) {
        return res.status(400).json({
          error: 'Please select a valid destination using search or corridor quick-pick.',
        });
      }

      const [savedRequest] = await db
        .insert(rideRequests)
        .values({
          userId: user.id,
          flightNumber,
          airportCode,
          terminal,
          arrivalTime,
          baggageMinutes,
          destinationName,
          destinationArea,
          destinationLat,
          destinationLng,
          destinationPlaceId,
          passengerCount,
          maxWaitMinutes,
          splitPreference,
          status: 'searching',
        })
        .returning();

      const config = await getActiveConfig();
      const activeGroups = await db
        .select()
        .from(rideGroups)
        .where(
          and(
            eq(rideGroups.airportCode, airportCode),
            inArray(rideGroups.status, ['forming', 'driver_assigned', 'driver_arriving'])
          )
        );

      const evaluations = [];
      for (const grp of activeGroups) {
        const paxRows = await db
          .select({
            rp: ridePassengers,
            fullName: users.fullName,
            verificationStatus: users.verificationStatus,
            ratingAvg: passengerProfiles.ratingAvg,
          })
          .from(ridePassengers)
          .innerJoin(users, eq(ridePassengers.userId, users.id))
          .leftJoin(passengerProfiles, eq(passengerProfiles.userId, users.id))
          .where(
            and(
              eq(ridePassengers.rideGroupId, grp.id),
              inArray(ridePassengers.boardingStatus, ['confirmed', 'boarded'])
            )
          );

        let driverName: string | null = null;
        let driverRating: number | null = null;
        let vehicleModel: string | null = null;
        let vehicleReg: string | null = null;
        let vehicleType: string | null = null;

        if (grp.driverId) {
          const drvRows = await db
            .select({ fullName: users.fullName, ratingAvg: driverProfiles.ratingAvg })
            .from(driverProfiles)
            .innerJoin(users, eq(driverProfiles.userId, users.id))
            .where(eq(driverProfiles.id, grp.driverId))
            .limit(1);
          if (drvRows[0]) {
            driverName = drvRows[0].fullName;
            driverRating = drvRows[0].ratingAvg;
          }
        }
        if (grp.vehicleId) {
          const vehRows = await db
            .select()
            .from(vehicles)
            .where(eq(vehicles.id, grp.vehicleId))
            .limit(1);
          if (vehRows[0]) {
            vehicleModel = vehRows[0].makeModel;
            vehicleReg = vehRows[0].registrationNumber;
            vehicleType = vehRows[0].vehicleType;
          }
        }

        const evalResult = evaluateGroupMatch(
          {
            airportCode,
            terminal,
            flightNumber,
            arrivalTime,
            baggageMinutes,
            destinationName,
            destinationArea,
            destinationLat,
            destinationLng,
            passengerCount,
            maxWaitMinutes,
            splitPreference,
          },
          {
            id: grp.id,
            groupCode: grp.groupCode,
            airportCode: grp.airportCode,
            terminal: grp.terminal,
            flightNumbers: grp.flightNumbers,
            corridorName: grp.corridorName,
            pickupZone: grp.pickupZone,
            estimatedPickupTime: grp.estimatedPickupTime,
            maxSeats: grp.maxSeats,
            occupiedSeats: grp.occupiedSeats,
            totalFareInr: grp.totalFareInr,
            splitMethod: grp.splitMethod,
            status: grp.status,
            driverName,
            driverRating,
            vehicleModel,
            vehicleReg,
            vehicleType,
          },
          paxRows.map((p) => ({
            id: p.rp.id,
            userId: p.rp.userId,
            displayName: formatSafeDisplayName(p.fullName),
            verified: p.verificationStatus === 'verified',
            ratingAvg: p.ratingAvg || 4.85,
            flightNumber: p.rp.flightNumber,
            destinationName: p.rp.destinationName,
            destinationArea: p.rp.destinationArea,
            destinationLat: p.rp.destinationLat,
            destinationLng: p.rp.destinationLng,
            passengerCount: p.rp.passengerCount,
            directDistanceKm: p.rp.directDistanceKm,
          })),
          config
        );

        evaluations.push(evalResult);
      }

      const compatibleMatches = evaluations
        .filter((e) => e.compatible)
        .sort((a, b) => b.compatibilityScore - a.compatibilityScore);

      const incompatibleRejected = evaluations
        .filter((e) => !e.compatible)
        .slice(0, 3);

      const airport = getAirportByCode(airportCode);
      const directKm = estimateRoadKm(
        { lat: airport.lat, lng: airport.lng },
        { lat: destinationLat, lng: destinationLng }
      );
      const soloFareEstimateInr = calculateCabFareInr(directKm, 'sedan', config, 0);
      const potential3PaxFare = Math.round(soloFareEstimateInr / 3 / 5) * 5;

      res.json({
        requestId: savedRequest.id,
        config,
        matches: compatibleMatches,
        rejectedGroups: incompatibleRejected,
        newPoolOption: {
          airportCode,
          terminal,
          flightNumber,
          destinationName,
          destinationArea,
          destinationLat,
          destinationLng,
          directDistanceKm: directKm,
          estimatedDurationMins: estimateTravelMinutes(directKm),
          soloFareEstimateInr,
          projected3PassengerShareInr: potential3PaxFare,
          projectedSavingsInr: Math.max(0, soloFareEstimateInr - potential3PaxFare),
          estimatedPickupTime: new Date(
            arrivalTime.getTime() + baggageMinutes * 60_000
          ).toISOString(),
        },
      });
    } catch (error) {
      console.error('Search matches error:', error);
      res.status(500).json({ error: 'Unable to run passenger matching right now.' });
    }
  });

  app.post('/api/rides/groups', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      const body = req.body || {};
      const airportCode = String(body.airportCode || 'BOM').toUpperCase();
      const airport = getAirportByCode(airportCode);
      const terminal = String(body.terminal || airport.terminals[0]).slice(0, 20);
      const flightNumber = normalizeFlightNumber(String(body.flightNumber || '6E 5032'));
      const arrivalTime = body.arrivalTime
        ? new Date(body.arrivalTime)
        : new Date(Date.now() + 35 * 60_000);
      const baggageMinutes = Math.min(60, Math.max(10, Number(body.baggageMinutes) || 20));
      const destinationName = String(body.destinationName || '').trim().slice(0, 160);
      const destinationArea = String(body.destinationArea || destinationName.split(',')[0] || 'Thane')
        .trim()
        .slice(0, 80);
      const destinationLat = Number(body.destinationLat);
      const destinationLng = Number(body.destinationLng);
      const passengerCount = Math.min(3, Math.max(1, Number(body.passengerCount) || 1));
      const splitMethod: SplitMethod = body.splitMethod === 'distance' ? 'distance' : 'equal';
      const maxSeats = body.vehicleTier === 'suv' ? 6 : 4;
      const paymentMethod = String(body.paymentMethod || 'upi_demo');

      if (!destinationName || Number.isNaN(destinationLat) || Number.isNaN(destinationLng)) {
        return res.status(400).json({ error: 'Valid destination coordinates are required.' });
      }

      const config = await getActiveConfig();
      const directKm = estimateRoadKm(
        { lat: airport.lat, lng: airport.lng },
        { lat: destinationLat, lng: destinationLng }
      );
      const totalFareInr = calculateCabFareInr(
        directKm,
        maxSeats === 6 ? 'suv' : 'sedan',
        config,
        0
      );
      const commissionInr = Math.round((totalFareInr * config.commissionPct) / 100);
      const driverEarningsInr = totalFareInr - commissionInr;
      const estimatedPickupTime = new Date(arrivalTime.getTime() + baggageMinutes * 60_000);

      const [group] = await db
        .insert(rideGroups)
        .values({
          groupCode: generateRef(`FP-${airportCode}`),
          airportCode,
          terminal,
          flightNumbers: flightNumber,
          corridorName: `${airport.city} Corridor · ${destinationArea}`,
          pickupZone: airport.pickupZoneDefault.replace('Terminal 2', `Terminal ${terminal.replace('T', '')}`),
          estimatedPickupTime,
          maxSeats,
          occupiedSeats: passengerCount,
          totalFareInr,
          platformCommissionPct: config.commissionPct,
          driverEarningsInr,
          splitMethod,
          routeDistanceKm: directKm,
          routeDurationMins: estimateTravelMinutes(directKm),
          routeOverlapScore: 100,
          status: 'forming',
          currentLat: airport.lat,
          currentLng: airport.lng,
        })
        .returning();

      await db.insert(ridePassengers).values({
        rideGroupId: group.id,
        userId: user.id,
        flightNumber,
        destinationName,
        destinationArea,
        destinationLat,
        destinationLng,
        dropOrder: 1,
        passengerCount,
        soloFareEstimateInr: totalFareInr,
        sharedFareInr: totalFareInr,
        savingsInr: 0,
        directDistanceKm: directKm,
        detourMinutes: 0,
        boardingStatus: 'confirmed',
      });

      const bookingRef = generateRef('FPB');
      const shareToken = crypto.randomBytes(10).toString('hex');
      const [booking] = await db
        .insert(bookings)
        .values({
          bookingRef,
          rideGroupId: group.id,
          userId: user.id,
          passengerCount,
          fareAmountInr: totalFareInr,
          soloEstimateInr: totalFareInr,
          savingsInr: 0,
          commissionInr,
          splitMethod,
          status: 'confirmed',
          shareToken,
        })
        .returning();

      await db.insert(payments).values({
        bookingId: booking.id,
        userId: user.id,
        amountInr: totalFareInr,
        method: paymentMethod,
        status: 'simulated_paid',
        transactionRef: `SIM-${bookingRef}`,
      });

      await db.insert(notifications).values({
        userId: user.id,
        title: `Shared Pool ${group.groupCode} created`,
        message: `Open for co-passengers on ${flightNumber} heading towards ${destinationArea}. Your fare drops automatically as travellers join.`,
        category: 'booking',
      });

      res.status(201).json({ group, booking });
    } catch (error) {
      console.error('Create ride group error:', error);
      res.status(500).json({ error: 'Unable to create shared ride group.' });
    }
  });

  app.post('/api/rides/groups/:id/join', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      const groupId = Number(req.params.id);
      if (!Number.isInteger(groupId)) return res.status(400).json({ error: 'Invalid ride group ID.' });

      const [group] = await db
        .select()
        .from(rideGroups)
        .where(eq(rideGroups.id, groupId))
        .limit(1);
      if (!group) return res.status(404).json({ error: 'Shared ride group not found.' });
      if (!['forming', 'driver_assigned', 'driver_arriving'].includes(group.status)) {
        return res.status(400).json({ error: 'This shared ride is no longer accepting passengers.' });
      }

      const passengerCount = Math.min(3, Math.max(1, Number(req.body?.passengerCount) || 1));
      if (group.occupiedSeats + passengerCount > group.maxSeats) {
        return res.status(400).json({ error: 'Not enough seats remaining in this shared cab.' });
      }

      const existingMembership = await db
        .select()
        .from(ridePassengers)
        .where(
          and(
            eq(ridePassengers.rideGroupId, groupId),
            eq(ridePassengers.userId, user.id),
            inArray(ridePassengers.boardingStatus, ['confirmed', 'boarded'])
          )
        )
        .limit(1);
      if (existingMembership.length > 0) {
        return res.status(400).json({ error: 'You have already joined this shared ride group.' });
      }

      const airport = getAirportByCode(group.airportCode);
      const destinationName = String(req.body?.destinationName || '').trim().slice(0, 160);
      const destinationArea = String(
        req.body?.destinationArea || destinationName.split(',')[0] || 'Thane'
      )
        .trim()
        .slice(0, 80);
      const destinationLat = Number(req.body?.destinationLat);
      const destinationLng = Number(req.body?.destinationLng);
      const flightNumber = normalizeFlightNumber(String(req.body?.flightNumber || group.flightNumbers.split(',')[0]));
      const splitMethod: SplitMethod = req.body?.splitMethod === 'distance' ? 'distance' : 'equal';
      const paymentMethod = String(req.body?.paymentMethod || 'upi_demo');
      const rideRequestId = req.body?.rideRequestId ? Number(req.body.rideRequestId) : null;

      if (!destinationName || Number.isNaN(destinationLat) || Number.isNaN(destinationLng)) {
        return res.status(400).json({ error: 'Destination coordinates are required to join.' });
      }

      const config = await getActiveConfig();
      const directKm = estimateRoadKm(
        { lat: airport.lat, lng: airport.lng },
        { lat: destinationLat, lng: destinationLng }
      );
      const soloFare = calculateCabFareInr(directKm, 'sedan', config, 0);

      await db.insert(ridePassengers).values({
        rideGroupId: groupId,
        userId: user.id,
        rideRequestId,
        flightNumber,
        destinationName,
        destinationArea,
        destinationLat,
        destinationLng,
        dropOrder: group.occupiedSeats + 1,
        passengerCount,
        soloFareEstimateInr: soloFare,
        sharedFareInr: Math.round(soloFare * 0.55),
        savingsInr: Math.round(soloFare * 0.45),
        directDistanceKm: directKm,
        detourMinutes: 5,
        boardingStatus: 'confirmed',
      });

      if (rideRequestId) {
        await db
          .update(rideRequests)
          .set({ status: 'matched' })
          .where(and(eq(rideRequests.id, rideRequestId), eq(rideRequests.userId, user.id)));
      }

      const bookingRef = generateRef('FPB');
      const shareToken = crypto.randomBytes(10).toString('hex');
      const [createdBooking] = await db
        .insert(bookings)
        .values({
          bookingRef,
          rideGroupId: groupId,
          userId: user.id,
          passengerCount,
          fareAmountInr: Math.round(soloFare * 0.55),
          soloEstimateInr: soloFare,
          savingsInr: Math.round(soloFare * 0.45),
          commissionInr: Math.round((soloFare * 0.55 * config.commissionPct) / 100),
          splitMethod,
          status: group.driverId ? 'driver_assigned' : 'confirmed',
          shareToken,
        })
        .returning();

      const updatedGroup = await recalculateGroupFares(groupId, splitMethod);

      const [refreshedBooking] = await db
        .select()
        .from(bookings)
        .where(eq(bookings.id, createdBooking.id))
        .limit(1);

      await db.insert(payments).values({
        bookingId: refreshedBooking.id,
        userId: user.id,
        amountInr: refreshedBooking.fareAmountInr,
        method: paymentMethod,
        status: 'simulated_paid',
        transactionRef: `SIM-${bookingRef}`,
      });

      await db
        .update(passengerProfiles)
        .set({
          totalTrips: sql`${passengerProfiles.totalTrips} + 1`,
          totalSavedInr: sql`${passengerProfiles.totalSavedInr} + ${refreshedBooking.savingsInr}`,
        })
        .where(eq(passengerProfiles.userId, user.id));

      await db.insert(notifications).values({
        userId: user.id,
        title: `Booking ${bookingRef} confirmed`,
        message: `You joined ${group.groupCode} (${destinationArea}). Illustrative shared fare: ₹${refreshedBooking.fareAmountInr} (saving ₹${refreshedBooking.savingsInr}).`,
        category: 'booking',
      });

      res.status(201).json({ group: updatedGroup, booking: refreshedBooking });
    } catch (error) {
      console.error('Join ride group error:', error);
      res.status(500).json({ error: 'Unable to join this shared ride group.' });
    }
  });

  app.get('/api/rides/groups/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const groupId = Number(req.params.id);
      if (!Number.isInteger(groupId)) return res.status(400).json({ error: 'Invalid group ID.' });

      const [group] = await db
        .select()
        .from(rideGroups)
        .where(eq(rideGroups.id, groupId))
        .limit(1);
      if (!group) return res.status(404).json({ error: 'Ride group not found.' });

      const paxRows = await db
        .select({
          rp: ridePassengers,
          fullName: users.fullName,
          verificationStatus: users.verificationStatus,
          ratingAvg: passengerProfiles.ratingAvg,
        })
        .from(ridePassengers)
        .innerJoin(users, eq(ridePassengers.userId, users.id))
        .leftJoin(passengerProfiles, eq(passengerProfiles.userId, users.id))
        .where(
          and(
            eq(ridePassengers.rideGroupId, groupId),
            inArray(ridePassengers.boardingStatus, ['confirmed', 'boarded', 'dropped'])
          )
        )
        .orderBy(ridePassengers.dropOrder);

      let driver: {
        name: string;
        ratingAvg: number;
        completedTrips: number;
        verified: boolean;
        vehicleModel: string;
        registrationNumber: string;
        vehicleType: string;
        color: string;
      } | null = null;

      if (group.driverId) {
        const [drv] = await db
          .select({
            fullName: users.fullName,
            ratingAvg: driverProfiles.ratingAvg,
            completedTrips: driverProfiles.completedTrips,
            verificationStatus: driverProfiles.verificationStatus,
          })
          .from(driverProfiles)
          .innerJoin(users, eq(driverProfiles.userId, users.id))
          .where(eq(driverProfiles.id, group.driverId))
          .limit(1);
        const [veh] = group.vehicleId
          ? await db.select().from(vehicles).where(eq(vehicles.id, group.vehicleId)).limit(1)
          : [];
        if (drv) {
          driver = {
            name: drv.fullName,
            ratingAvg: drv.ratingAvg,
            completedTrips: drv.completedTrips,
            verified: drv.verificationStatus === 'verified',
            vehicleModel: veh?.makeModel || 'Executive Sedan',
            registrationNumber: veh?.registrationNumber || 'Pending Allocation',
            vehicleType: veh?.vehicleType || 'sedan',
            color: veh?.color || 'Pearl White',
          };
        }
      }

      res.json({
        group,
        driver,
        passengers: paxRows.map((row) => ({
          id: row.rp.id,
          isSelf: row.rp.userId === req.dbUser!.id,
          displayName:
            row.rp.userId === req.dbUser!.id
              ? row.fullName
              : formatSafeDisplayName(row.fullName),
          verified: row.verificationStatus === 'verified',
          ratingAvg: row.ratingAvg || 4.88,
          flightNumber: row.rp.flightNumber,
          destinationName: row.rp.destinationName,
          destinationArea: row.rp.destinationArea,
          destinationLat: row.rp.destinationLat,
          destinationLng: row.rp.destinationLng,
          dropOrder: row.rp.dropOrder,
          passengerCount: row.rp.passengerCount,
          soloFareEstimateInr: row.rp.soloFareEstimateInr,
          sharedFareInr: row.rp.sharedFareInr,
          savingsInr: row.rp.savingsInr,
          directDistanceKm: row.rp.directDistanceKm,
          boardingStatus: row.rp.boardingStatus,
        })),
      });
    } catch (error) {
      console.error('Get group details error:', error);
      res.status(500).json({ error: 'Unable to fetch shared ride details.' });
    }
  });

  // =========================================================================
  // PASSENGER BOOKINGS, LIVE TRACKING, CANCELLATION, REVIEWS & SOS
  // =========================================================================
  app.get('/api/bookings', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      const userBookings = await db
        .select({
          booking: bookings,
          group: rideGroups,
        })
        .from(bookings)
        .innerJoin(rideGroups, eq(bookings.rideGroupId, rideGroups.id))
        .where(eq(bookings.userId, user.id))
        .orderBy(desc(bookings.createdAt));

      const enriched = [];
      for (const row of userBookings) {
        let driverInfo = null;
        if (row.group.driverId) {
          const [drv] = await db
            .select({
              id: driverProfiles.id,
              name: users.fullName,
              ratingAvg: driverProfiles.ratingAvg,
              verified: driverProfiles.verificationStatus,
            })
            .from(driverProfiles)
            .innerJoin(users, eq(driverProfiles.userId, users.id))
            .where(eq(driverProfiles.id, row.group.driverId))
            .limit(1);
          const [veh] = row.group.vehicleId
            ? await db.select().from(vehicles).where(eq(vehicles.id, row.group.vehicleId)).limit(1)
            : [];
          if (drv) {
            driverInfo = {
              id: drv.id,
              name: drv.name,
              ratingAvg: drv.ratingAvg,
              verified: drv.verified === 'verified',
              vehicleModel: veh?.makeModel || 'AC Sedan',
              registrationNumber: veh?.registrationNumber || '',
              color: veh?.color || 'White',
            };
          }
        }

        const stops = await db
          .select({
            id: ridePassengers.id,
            destinationName: ridePassengers.destinationName,
            destinationArea: ridePassengers.destinationArea,
            destinationLat: ridePassengers.destinationLat,
            destinationLng: ridePassengers.destinationLng,
            dropOrder: ridePassengers.dropOrder,
            isSelf: sql<boolean>`${ridePassengers.userId} = ${user.id}`,
          })
          .from(ridePassengers)
          .where(
            and(
              eq(ridePassengers.rideGroupId, row.group.id),
              inArray(ridePassengers.boardingStatus, ['confirmed', 'boarded', 'dropped'])
            )
          )
          .orderBy(ridePassengers.dropOrder);

        const [existingReview] = await db
          .select()
          .from(reviews)
          .where(eq(reviews.bookingId, row.booking.id))
          .limit(1);

        const [payment] = await db
          .select()
          .from(payments)
          .where(eq(payments.bookingId, row.booking.id))
          .limit(1);

        enriched.push({
          ...row.booking,
          group: row.group,
          driver: driverInfo,
          stops,
          payment: payment || null,
          reviewed: Boolean(existingReview),
          review: existingReview || null,
        });
      }

      res.json({ bookings: enriched });
    } catch (error) {
      console.error('Fetch bookings error:', error);
      res.status(500).json({ error: 'Unable to load your bookings.' });
    }
  });

  app.post('/api/bookings/:id/cancel', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      const bookingId = Number(req.params.id);
      if (!Number.isInteger(bookingId)) return res.status(400).json({ error: 'Invalid booking ID.' });

      const [booking] = await db
        .select()
        .from(bookings)
        .where(and(eq(bookings.id, bookingId), eq(bookings.userId, user.id)))
        .limit(1);
      if (!booking) return res.status(404).json({ error: 'Booking not found.' });
      if (['completed', 'cancelled'].includes(booking.status)) {
        return res.status(400).json({ error: 'This booking cannot be cancelled.' });
      }

      const reason = String(req.body?.reason || 'Passenger changed travel plans').slice(0, 160);
      await db
        .update(bookings)
        .set({ status: 'cancelled', cancellationReason: reason })
        .where(eq(bookings.id, bookingId));

      await db
        .update(ridePassengers)
        .set({ boardingStatus: 'cancelled' })
        .where(
          and(
            eq(ridePassengers.rideGroupId, booking.rideGroupId),
            eq(ridePassengers.userId, user.id)
          )
        );

      await db
        .update(payments)
        .set({ status: 'refunded' })
        .where(eq(payments.bookingId, bookingId));

      const remaining = await db
        .select()
        .from(ridePassengers)
        .where(
          and(
            eq(ridePassengers.rideGroupId, booking.rideGroupId),
            inArray(ridePassengers.boardingStatus, ['confirmed', 'boarded'])
          )
        );

      if (remaining.length === 0) {
        await db
          .update(rideGroups)
          .set({ status: 'cancelled', occupiedSeats: 0 })
          .where(eq(rideGroups.id, booking.rideGroupId));
      } else {
        await recalculateGroupFares(booking.rideGroupId);
      }

      await db.insert(notifications).values({
        userId: user.id,
        title: `Booking ${booking.bookingRef} cancelled`,
        message: 'Simulated payment refunded under FLYPOOL free airport cancellation window.',
        category: 'booking',
      });

      res.json({ cancelled: true, refundStatus: 'simulated_refunded' });
    } catch (error) {
      console.error('Cancel booking error:', error);
      res.status(500).json({ error: 'Unable to cancel booking.' });
    }
  });

  app.post('/api/bookings/:id/review', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      const bookingId = Number(req.params.id);
      if (!Number.isInteger(bookingId)) return res.status(400).json({ error: 'Invalid booking ID.' });

      const [booking] = await db
        .select()
        .from(bookings)
        .where(and(eq(bookings.id, bookingId), eq(bookings.userId, user.id)))
        .limit(1);
      if (!booking) return res.status(404).json({ error: 'Booking not found.' });

      const [group] = await db
        .select()
        .from(rideGroups)
        .where(eq(rideGroups.id, booking.rideGroupId))
        .limit(1);

      const rating = Math.min(5, Math.max(1, Number(req.body?.rating) || 5));
      const punctualityRating = Math.min(5, Math.max(1, Number(req.body?.punctualityRating) || rating));
      const safetyRating = Math.min(5, Math.max(1, Number(req.body?.safetyRating) || rating));
      const comment = String(req.body?.comment || '').trim().slice(0, 400);

      const [created] = await db
        .insert(reviews)
        .values({
          bookingId: booking.id,
          rideGroupId: booking.rideGroupId,
          reviewerId: user.id,
          driverId: group?.driverId || null,
          rating,
          punctualityRating,
          safetyRating,
          comment,
        })
        .returning();

      res.status(201).json({ review: created });
    } catch (error) {
      console.error('Review submit error:', error);
      res.status(500).json({ error: 'Unable to submit feedback.' });
    }
  });

  app.post('/api/bookings/:id/sos', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      const bookingId = Number(req.params.id);
      if (!Number.isInteger(bookingId)) return res.status(400).json({ error: 'Invalid booking ID.' });

      const [booking] = await db
        .select()
        .from(bookings)
        .where(and(eq(bookings.id, bookingId), eq(bookings.userId, user.id)))
        .limit(1);
      if (!booking) return res.status(404).json({ error: 'Booking not found.' });

      const note = String(
        req.body?.note || 'Emergency SOS alert triggered during airport transfer.'
      ).slice(0, 300);

      await db
        .update(bookings)
        .set({ sosTriggered: true })
        .where(eq(bookings.id, bookingId));

      const [report] = await db
        .insert(safetyReports)
        .values({
          reporterId: user.id,
          rideGroupId: booking.rideGroupId,
          reportType: 'sos',
          severity: 'high',
          summary: `[SOS · ${booking.bookingRef}] ${note}`,
          status: 'open',
        })
        .returning();

      const contacts = await db
        .select()
        .from(emergencyContacts)
        .where(eq(emergencyContacts.userId, user.id));

      await db.insert(notifications).values({
        userId: user.id,
        title: 'Emergency SOS Logged (Simulated Dispatch)',
        message: `Incident #${report.id} escalated to FLYPOOL Safety Desk. ${contacts.length} trusted contact(s) queued for trip-link alert.`,
        category: 'safety',
      });

      res.status(201).json({
        report,
        notifiedContactsCount: contacts.length,
        shareToken: booking.shareToken,
      });
    } catch (error) {
      console.error('SOS error:', error);
      res.status(500).json({ error: 'Unable to trigger SOS alert.' });
    }
  });

  app.post('/api/bookings/:id/simulate-step', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      const bookingId = Number(req.params.id);
      const [booking] = await db
        .select()
        .from(bookings)
        .where(and(eq(bookings.id, bookingId), eq(bookings.userId, user.id)))
        .limit(1);
      if (!booking) return res.status(404).json({ error: 'Booking not found.' });

      const [group] = await db
        .select()
        .from(rideGroups)
        .where(eq(rideGroups.id, booking.rideGroupId))
        .limit(1);
      if (!group) return res.status(404).json({ error: 'Ride group not found.' });

      const stops = await db
        .select()
        .from(ridePassengers)
        .where(eq(ridePassengers.rideGroupId, group.id))
        .orderBy(ridePassengers.dropOrder);

      const targetStop = stops[stops.length - 1];
      const nextStatusMap: Record<string, string> = {
        forming: 'driver_assigned',
        driver_assigned: 'driver_arriving',
        driver_arriving: 'in_progress',
        in_progress: 'completed',
        completed: 'completed',
      };
      const nextStatus = nextStatusMap[group.status] || 'in_progress';
      const nextLat = targetStop
        ? Number(((group.currentLat + targetStop.destinationLat) / 2).toFixed(5))
        : group.currentLat;
      const nextLng = targetStop
        ? Number(((group.currentLng + targetStop.destinationLng) / 2).toFixed(5))
        : group.currentLng;

      const [updatedGroup] = await db
        .update(rideGroups)
        .set({
          status: nextStatus,
          currentLat: nextStatus === 'completed' && targetStop ? targetStop.destinationLat : nextLat,
          currentLng: nextStatus === 'completed' && targetStop ? targetStop.destinationLng : nextLng,
        })
        .where(eq(rideGroups.id, group.id))
        .returning();

      await db
        .update(bookings)
        .set({
          status:
            nextStatus === 'completed'
              ? 'completed'
              : nextStatus === 'in_progress'
              ? 'in_progress'
              : 'driver_assigned',
        })
        .where(eq(bookings.rideGroupId, group.id));

      res.json({ group: updatedGroup });
    } catch (error) {
      console.error('Simulate tracking step error:', error);
      res.status(500).json({ error: 'Unable to advance simulated trip stage.' });
    }
  });

  // =========================================================================
  // DRIVER DASHBOARD ROUTES
  // =========================================================================
  app.post('/api/driver/register', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      const licenseNumber = String(req.body?.licenseNumber || '').trim().toUpperCase().slice(0, 32);
      const currentAirport = ['BOM', 'DEL', 'BLR', 'HYD'].includes(String(req.body?.currentAirport))
        ? String(req.body.currentAirport)
        : 'BOM';
      const makeModel = String(req.body?.makeModel || '').trim().slice(0, 60);
      const registrationNumber = String(req.body?.registrationNumber || '')
        .trim()
        .toUpperCase()
        .slice(0, 20);
      const vehicleType = ['sedan', 'suv', 'ev_sedan'].includes(String(req.body?.vehicleType))
        ? String(req.body.vehicleType)
        : 'sedan';
      const color = String(req.body?.color || 'Pearl White').trim().slice(0, 30);

      if (licenseNumber.length < 6 || !makeModel || registrationNumber.length < 6) {
        return res.status(400).json({
          error: 'Please enter a valid driving licence number, vehicle model, and registration plate.',
        });
      }

      const [drv] = await db
        .insert(driverProfiles)
        .values({
          userId: user.id,
          licenseNumber,
          licenseVerified: false,
          aadhaarVerified: false,
          policeClearanceVerified: false,
          verificationStatus: 'pending',
          isAvailable: true,
          currentAirport,
        })
        .onConflictDoUpdate({
          target: driverProfiles.userId,
          set: {
            licenseNumber,
            currentAirport,
          },
        })
        .returning();

      const existingVeh = await db
        .select()
        .from(vehicles)
        .where(eq(vehicles.driverId, drv.id))
        .limit(1);

      let vehicleRow;
      if (existingVeh.length > 0) {
        [vehicleRow] = await db
          .update(vehicles)
          .set({
            makeModel,
            registrationNumber,
            vehicleType,
            seatCapacity: vehicleType === 'suv' ? 6 : 4,
            luggageCapacity: vehicleType === 'suv' ? 6 : 4,
            color,
          })
          .where(eq(vehicles.id, existingVeh[0].id))
          .returning();
      } else {
        [vehicleRow] = await db
          .insert(vehicles)
          .values({
            driverId: drv.id,
            makeModel,
            registrationNumber,
            vehicleType,
            seatCapacity: vehicleType === 'suv' ? 6 : 4,
            luggageCapacity: vehicleType === 'suv' ? 6 : 4,
            color,
          })
          .returning();
      }

      if (user.role === 'passenger') {
        await db.update(users).set({ role: 'driver' }).where(eq(users.id, user.id));
      }

      await db.insert(notifications).values({
        userId: user.id,
        title: 'Driver Partner Registration Received',
        message: `Vehicle ${makeModel} (${registrationNumber}) registered for ${currentAirport}. Document verification is pending admin review.`,
        category: 'driver',
      });

      res.status(201).json({ driverProfile: drv, vehicle: vehicleRow });
    } catch (error) {
      console.error('Driver registration error:', error);
      res.status(500).json({ error: 'Unable to complete driver registration. Registration plate may already be in use.' });
    }
  });

  app.get('/api/driver/dashboard', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      let [drv] = await db
        .select()
        .from(driverProfiles)
        .where(eq(driverProfiles.userId, user.id))
        .limit(1);

      const drvVehicles = drv
        ? await db.select().from(vehicles).where(eq(vehicles.driverId, drv.id))
        : [];

      const airportFilter = drv?.currentAirport || 'BOM';

      // Incoming unassigned shared ride pools
      const incomingRaw = await db
        .select()
        .from(rideGroups)
        .where(
          and(
            eq(rideGroups.airportCode, airportFilter),
            eq(rideGroups.status, 'forming'),
            sql`${rideGroups.driverId} IS NULL`
          )
        )
        .orderBy(rideGroups.estimatedPickupTime);

      const enrichGroup = async (g: typeof rideGroups.$inferSelect) => {
        const stops = await db
          .select({
            id: ridePassengers.id,
            destinationName: ridePassengers.destinationName,
            destinationArea: ridePassengers.destinationArea,
            destinationLat: ridePassengers.destinationLat,
            destinationLng: ridePassengers.destinationLng,
            dropOrder: ridePassengers.dropOrder,
            passengerCount: ridePassengers.passengerCount,
            flightNumber: ridePassengers.flightNumber,
          })
          .from(ridePassengers)
          .where(
            and(
              eq(ridePassengers.rideGroupId, g.id),
              inArray(ridePassengers.boardingStatus, ['confirmed', 'boarded', 'dropped'])
            )
          )
          .orderBy(ridePassengers.dropOrder);
        return { ...g, stops };
      };

      const incomingRequests = await Promise.all(incomingRaw.map(enrichGroup));

      const myAssignedRaw = drv
        ? await db
            .select()
            .from(rideGroups)
            .where(eq(rideGroups.driverId, drv.id))
            .orderBy(desc(rideGroups.createdAt))
        : [];
      const myAssigned = await Promise.all(myAssignedRaw.map(enrichGroup));

      const activeTrips = myAssigned.filter((g) =>
        ['driver_assigned', 'driver_arriving', 'in_progress'].includes(g.status)
      );
      const completedTrips = myAssigned.filter((g) => g.status === 'completed');

      res.json({
        registered: Boolean(drv),
        driverProfile: drv || null,
        vehicle: drvVehicles[0] || null,
        incomingRequests,
        activeTrips,
        completedTrips,
        earningsSummary: {
          totalEarningsInr: drv?.totalEarningsInr || 0,
          completedTripsCount: drv?.completedTrips || 0,
          pendingPayoutInr: activeTrips.reduce((sum, t) => sum + t.driverEarningsInr, 0),
          ratingAvg: drv?.ratingAvg || 4.85,
        },
      });
    } catch (error) {
      console.error('Driver dashboard error:', error);
      res.status(500).json({ error: 'Unable to load driver dashboard.' });
    }
  });

  app.put('/api/driver/availability', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      const isAvailable = Boolean(req.body?.isAvailable);
      const currentAirport = ['BOM', 'DEL', 'BLR', 'HYD'].includes(String(req.body?.currentAirport))
        ? String(req.body.currentAirport)
        : undefined;

      const [updated] = await db
        .update(driverProfiles)
        .set({
          isAvailable,
          ...(currentAirport ? { currentAirport } : {}),
        })
        .where(eq(driverProfiles.userId, user.id))
        .returning();
      if (!updated) return res.status(404).json({ error: 'Driver profile not found.' });
      res.json({ driverProfile: updated });
    } catch (error) {
      console.error('Toggle availability error:', error);
      res.status(500).json({ error: 'Unable to update availability.' });
    }
  });

  app.post('/api/driver/groups/:id/accept', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      const groupId = Number(req.params.id);
      const [drv] = await db
        .select()
        .from(driverProfiles)
        .where(eq(driverProfiles.userId, user.id))
        .limit(1);
      if (!drv) return res.status(403).json({ error: 'Please complete driver registration first.' });

      const [veh] = await db
        .select()
        .from(vehicles)
        .where(eq(vehicles.driverId, drv.id))
        .limit(1);

      const [group] = await db
        .select()
        .from(rideGroups)
        .where(eq(rideGroups.id, groupId))
        .limit(1);
      if (!group) return res.status(404).json({ error: 'Ride group not found.' });
      if (group.driverId && group.driverId !== drv.id) {
        return res.status(409).json({ error: 'Another driver has already accepted this shared ride.' });
      }

      const [updated] = await db
        .update(rideGroups)
        .set({
          driverId: drv.id,
          vehicleId: veh?.id || null,
          status: 'driver_assigned',
        })
        .where(eq(rideGroups.id, groupId))
        .returning();

      await db
        .update(bookings)
        .set({ status: 'driver_assigned' })
        .where(
          and(
            eq(bookings.rideGroupId, groupId),
            eq(bookings.status, 'confirmed')
          )
        );

      const paxList = await db
        .select({ userId: ridePassengers.userId })
        .from(ridePassengers)
        .where(eq(ridePassengers.rideGroupId, groupId));

      for (const p of paxList) {
        await db.insert(notifications).values({
          userId: p.userId,
          title: `Driver assigned to ${group.groupCode}`,
          message: `${user.fullName} (${veh?.makeModel || 'Sedan'} · ${veh?.registrationNumber || ''}) will meet you at ${group.pickupZone}.`,
          category: 'driver',
        });
      }

      res.json({ group: updated });
    } catch (error) {
      console.error('Accept group error:', error);
      res.status(500).json({ error: 'Unable to accept shared ride request.' });
    }
  });

  app.put('/api/driver/groups/:id/status', requireAuth, async (req: AuthRequest, res) => {
    try {
      const user = req.dbUser!;
      const groupId = Number(req.params.id);
      const nextStatus = String(req.body?.status || '');
      if (!['driver_arriving', 'in_progress', 'completed'].includes(nextStatus)) {
        return res.status(400).json({ error: 'Invalid trip status transition.' });
      }

      const [drv] = await db
        .select()
        .from(driverProfiles)
        .where(eq(driverProfiles.userId, user.id))
        .limit(1);
      if (!drv) return res.status(403).json({ error: 'Driver profile required.' });

      const [group] = await db
        .select()
        .from(rideGroups)
        .where(and(eq(rideGroups.id, groupId), eq(rideGroups.driverId, drv.id)))
        .limit(1);
      if (!group) return res.status(404).json({ error: 'Assigned ride group not found.' });

      const stops = await db
        .select()
        .from(ridePassengers)
        .where(eq(ridePassengers.rideGroupId, groupId))
        .orderBy(ridePassengers.dropOrder);
      const lastStop = stops[stops.length - 1];

      const [updated] = await db
        .update(rideGroups)
        .set({
          status: nextStatus,
          ...(nextStatus === 'in_progress' && lastStop
            ? {
                currentLat: Number(((group.currentLat + lastStop.destinationLat) / 2).toFixed(5)),
                currentLng: Number(((group.currentLng + lastStop.destinationLng) / 2).toFixed(5)),
              }
            : {}),
          ...(nextStatus === 'completed' && lastStop
            ? {
                currentLat: lastStop.destinationLat,
                currentLng: lastStop.destinationLng,
              }
            : {}),
        })
        .where(eq(rideGroups.id, groupId))
        .returning();

      await db
        .update(bookings)
        .set({
          status: nextStatus === 'completed' ? 'completed' : nextStatus === 'in_progress' ? 'in_progress' : 'driver_assigned',
        })
        .where(
          and(
            eq(bookings.rideGroupId, groupId),
            inArray(bookings.status, ['confirmed', 'driver_assigned', 'in_progress'])
          )
        );

      if (nextStatus === 'completed' && group.status !== 'completed') {
        await db
          .update(driverProfiles)
          .set({
            completedTrips: sql`${driverProfiles.completedTrips} + 1`,
            totalEarningsInr: sql`${driverProfiles.totalEarningsInr} + ${group.driverEarningsInr}`,
          })
          .where(eq(driverProfiles.id, drv.id));
      }

      res.json({ group: updated });
    } catch (error) {
      console.error('Update trip status error:', error);
      res.status(500).json({ error: 'Unable to update trip status.' });
    }
  });

  // =========================================================================
  // ADMIN DASHBOARD ROUTES (Role-Based Authorization Enforced)
  // =========================================================================
  app.get('/api/admin/overview', requireAuth, requireAdmin, async (_req, res) => {
    try {
      const allUsers = await db.select().from(users).orderBy(desc(users.createdAt));
      const allDrivers = await db
        .select({
          driver: driverProfiles,
          user: {
            id: users.id,
            fullName: users.fullName,
            email: users.email,
            verificationStatus: users.verificationStatus,
          },
        })
        .from(driverProfiles)
        .innerJoin(users, eq(driverProfiles.userId, users.id))
        .orderBy(desc(driverProfiles.createdAt));

      const allVehicles = await db.select().from(vehicles);
      const allGroups = await db.select().from(rideGroups).orderBy(desc(rideGroups.createdAt));
      const allBookings = await db
        .select({
          booking: bookings,
          passengerName: users.fullName,
          groupCode: rideGroups.groupCode,
          corridorName: rideGroups.corridorName,
        })
        .from(bookings)
        .innerJoin(users, eq(bookings.userId, users.id))
        .innerJoin(rideGroups, eq(bookings.rideGroupId, rideGroups.id))
        .orderBy(desc(bookings.createdAt))
        .limit(30);

      const allReports = await db
        .select({
          report: safetyReports,
          reporterName: users.fullName,
        })
        .from(safetyReports)
        .innerJoin(users, eq(safetyReports.reporterId, users.id))
        .orderBy(desc(safetyReports.createdAt));

      const config = await getActiveConfig();

      const totalPassengers = allUsers.filter((u) => u.role === 'passenger' || u.role === 'admin').length;
      const totalDrivers = allDrivers.length;
      const totalBookings = allBookings.length;
      const activeSharedRides = allGroups.filter((g) =>
        ['forming', 'driver_assigned', 'driver_arriving', 'in_progress'].includes(g.status)
      ).length;
      const completedRides = allGroups.filter((g) => g.status === 'completed').length;
      const cancelledRides =
        allBookings.filter((b) => b.booking.status === 'cancelled').length;
      const platformRevenueInr = allBookings
        .filter((b) => b.booking.status !== 'cancelled')
        .reduce((sum, b) => sum + b.booking.commissionInr, 0);

      const totalSavingsInr = allBookings
        .filter((b) => b.booking.status !== 'cancelled')
        .reduce((sum, b) => sum + b.booking.savingsInr, 0);

      // Corridor analytics for Recharts
      const corridorCounts: Record<string, { corridor: string; rides: number; revenue: number }> = {};
      for (const g of allGroups) {
        const key = g.corridorName.split('·')[0].trim().slice(0, 22);
        if (!corridorCounts[key]) {
          corridorCounts[key] = { corridor: key, rides: 0, revenue: 0 };
        }
        corridorCounts[key].rides += 1;
        corridorCounts[key].revenue += Math.round((g.totalFareInr * g.platformCommissionPct) / 100);
      }

      res.json({
        kpis: {
          totalPassengers,
          totalDrivers,
          totalBookings,
          activeSharedRides,
          completedRides,
          cancelledRides,
          platformRevenueInr,
          totalSavingsInr,
        },
        passengers: allUsers.map((u) => ({
          id: u.id,
          fullName: u.fullName,
          email: u.email,
          role: u.role,
          verificationStatus: u.verificationStatus,
          govtIdType: u.govtIdType,
          govtIdLast4: u.govtIdLast4,
          createdAt: u.createdAt,
        })),
        drivers: allDrivers.map((d) => ({
          ...d.driver,
          fullName: d.user.fullName,
          email: d.user.email,
          vehicle: allVehicles.find((v) => v.driverId === d.driver.id) || null,
        })),
        bookings: allBookings.map((b) => ({
          ...b.booking,
          passengerName: b.passengerName,
          groupCode: b.groupCode,
          corridorName: b.corridorName,
        })),
        safetyReports: allReports.map((r) => ({
          ...r.report,
          reporterName: r.reporterName,
        })),
        corridorAnalytics: Object.values(corridorCounts),
        config,
      });
    } catch (error) {
      console.error('Admin overview error:', error);
      res.status(500).json({ error: 'Unable to load admin console metrics.' });
    }
  });

  app.put('/api/admin/users/:id/verify', requireAuth, requireAdmin, async (req, res) => {
    try {
      const userId = Number(req.params.id);
      const status = req.body?.status === 'verified' ? 'verified' : 'rejected';
      const [updated] = await db
        .update(users)
        .set({ verificationStatus: status })
        .where(eq(users.id, userId))
        .returning();
      if (!updated) return res.status(404).json({ error: 'User not found.' });

      await db.insert(notifications).values({
        userId,
        title: `Identity ${status === 'verified' ? 'Verified' : 'Requires Resubmission'}`,
        message:
          status === 'verified'
            ? 'Your FLYPOOL passenger profile now displays a Verified Traveller indicator.'
            : 'Please resubmit your ID document details from Profile & Settings.',
        category: 'verification',
      });

      res.json({ user: updated });
    } catch (error) {
      console.error('Admin verify user error:', error);
      res.status(500).json({ error: 'Unable to update user verification.' });
    }
  });

  app.put('/api/admin/drivers/:id/verify', requireAuth, requireAdmin, async (req, res) => {
    try {
      const driverId = Number(req.params.id);
      const status = req.body?.status === 'verified' ? 'verified' : 'rejected';
      const approved = status === 'verified';
      const [updated] = await db
        .update(driverProfiles)
        .set({
          verificationStatus: status,
          licenseVerified: approved,
          aadhaarVerified: approved,
          policeClearanceVerified: approved,
          isAvailable: approved,
        })
        .where(eq(driverProfiles.id, driverId))
        .returning();
      if (!updated) return res.status(404).json({ error: 'Driver profile not found.' });

      await db
        .update(users)
        .set({ verificationStatus: status })
        .where(eq(users.id, updated.userId));

      await db.insert(notifications).values({
        userId: updated.userId,
        title: `Driver Documents ${approved ? 'Approved' : 'Flagged'}`,
        message: approved
          ? 'You are now verified to accept FLYPOOL shared airport transfers.'
          : 'Your driver verification requires updated documentation.',
        category: 'verification',
      });

      res.json({ driver: updated });
    } catch (error) {
      console.error('Admin verify driver error:', error);
      res.status(500).json({ error: 'Unable to update driver verification.' });
    }
  });

  app.put('/api/admin/safety-reports/:id', requireAuth, requireAdmin, async (req, res) => {
    try {
      const reportId = Number(req.params.id);
      const status = ['open', 'investigating', 'resolved'].includes(String(req.body?.status))
        ? String(req.body.status)
        : 'investigating';
      const [updated] = await db
        .update(safetyReports)
        .set({ status })
        .where(eq(safetyReports.id, reportId))
        .returning();
      if (!updated) return res.status(404).json({ error: 'Safety report not found.' });
      res.json({ report: updated });
    } catch (error) {
      console.error('Update safety report error:', error);
      res.status(500).json({ error: 'Unable to update safety report.' });
    }
  });

  app.put('/api/admin/config', requireAuth, requireAdmin, async (req, res) => {
    try {
      const commissionPct = Math.min(30, Math.max(5, Number(req.body?.commissionPct) || 12));
      const maxDetourRatio = Math.min(0.6, Math.max(0.15, Number(req.body?.maxDetourRatio) || 0.38));
      const maxWaitMinutes = Math.min(90, Math.max(15, Number(req.body?.maxWaitMinutes) || 40));
      const maxArrivalWindowMins = Math.min(
        90,
        Math.max(15, Number(req.body?.maxArrivalWindowMins) || 45)
      );
      const baseAirportFareInr = Math.min(400, Math.max(100, Number(req.body?.baseAirportFareInr) || 180));
      const perKmRateInr = Math.min(50, Math.max(14, Number(req.body?.perKmRateInr) || 24));

      const existing = await db.select().from(platformConfig).limit(1);
      let saved;
      if (existing.length > 0) {
        [saved] = await db
          .update(platformConfig)
          .set({
            commissionPct,
            maxDetourRatio,
            maxWaitMinutes,
            maxArrivalWindowMins,
            baseAirportFareInr,
            perKmRateInr,
            updatedAt: new Date(),
          })
          .where(eq(platformConfig.id, existing[0].id))
          .returning();
      } else {
        [saved] = await db
          .insert(platformConfig)
          .values({
            commissionPct,
            maxDetourRatio,
            maxWaitMinutes,
            maxArrivalWindowMins,
            baseAirportFareInr,
            perKmRateInr,
          })
          .returning();
      }

      res.json({ config: saved });
    } catch (error) {
      console.error('Update platform config error:', error);
      res.status(500).json({ error: 'Unable to update matching configuration.' });
    }
  });

  // =========================================================================
  // OPTIONAL GEMINI AI CORRIDOR BRIEFING (Only where genuinely useful)
  // =========================================================================
  app.post('/api/ai/corridor-brief', requireAuth, async (req: AuthRequest, res) => {
    const airportCode = String(req.body?.airportCode || 'BOM').slice(0, 10);
    const terminal = String(req.body?.terminal || 'T2').slice(0, 15);
    const flightNumber = String(req.body?.flightNumber || '').slice(0, 20);
    const destinationArea = String(req.body?.destinationArea || 'Thane').slice(0, 60);
    const baggageMinutes = Number(req.body?.baggageMinutes) || 20;

    const fallbackTip = `Arriving at ${airportCode} ${terminal}${flightNumber ? ` on ${flightNumber}` : ''}, allow ~${baggageMinutes} mins for baggage claim before heading to the designated Level P4 shared pickup bay for the ${destinationArea} corridor.`;

    const apiKey = process.env.GEMINI_API_KEY;
    if (!apiKey || apiKey === 'MY_GEMINI_API_KEY') {
      return res.json({ tip: fallbackTip, source: 'heuristic' });
    }

    try {
      const ai = new GoogleGenAI({ apiKey });
      const response = await ai.models.generateContent({
        model: 'gemini-2.5-flash',
        contents: `Give a crisp 2-sentence practical airport pickup and highway corridor tip for an Indian domestic/international passenger landing at ${airportCode} Terminal ${terminal} (flight ${flightNumber || 'arrival'}) heading to ${destinationArea} with ${baggageMinutes} mins baggage wait. Plain text only, no markdown, no hype.`,
      });
      res.json({ tip: response.text?.trim() || fallbackTip, source: 'gemini' });
    } catch (error) {
      console.error('Gemini corridor brief fallback:', error);
      res.json({ tip: fallbackTip, source: 'heuristic' });
    }
  });

  // =========================================================================
  // VITE MIDDLEWARE (DEV) OR STATIC ASSETS (PROD)
  // =========================================================================
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`FLYPOOL server listening on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Fatal server startup error:', err);
  process.exit(1);
});
