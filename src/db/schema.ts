import { relations } from 'drizzle-orm';
import {
  boolean,
  doublePrecision,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
} from 'drizzle-orm/pg-core';

// 1. Users
export const users = pgTable('users', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(),
  email: text('email').notNull(),
  fullName: text('full_name').notNull(),
  phone: text('phone').default(''),
  role: text('role').notNull().default('passenger'), // 'passenger' | 'driver' | 'admin'
  avatarUrl: text('avatar_url').default(''),
  verificationStatus: text('verification_status').notNull().default('unverified'), // 'unverified' | 'pending' | 'verified' | 'rejected'
  govtIdType: text('govt_id_type').default(''),
  govtIdLast4: text('govt_id_last4').default(''),
  privacySharePhone: boolean('privacy_share_phone').notNull().default(false),
  privacyLiveLocationConsent: boolean('privacy_live_location_consent').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 2. Passenger Profiles
export const passengerProfiles = pgTable('passenger_profiles', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  preferredSplitMethod: text('preferred_split_method').notNull().default('equal'), // 'equal' | 'distance'
  maxWaitMinutes: integer('max_wait_minutes').notNull().default(35),
  preferredGenderPool: text('preferred_gender_pool').notNull().default('any'), // 'any' | 'same_gender'
  frequentAirport: text('frequent_airport').notNull().default('BOM'),
  ratingAvg: doublePrecision('rating_avg').notNull().default(4.9),
  totalTrips: integer('total_trips').notNull().default(0),
  totalSavedInr: integer('total_saved_inr').notNull().default(0),
  flightTicketVerified: boolean('flight_ticket_verified').notNull().default(false),
  pnrReference: text('pnr_reference').default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 3. Driver Profiles
export const driverProfiles = pgTable('driver_profiles', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  licenseNumber: text('license_number').notNull(),
  licenseVerified: boolean('license_verified').notNull().default(false),
  aadhaarVerified: boolean('aadhaar_verified').notNull().default(false),
  policeClearanceVerified: boolean('police_clearance_verified').notNull().default(false),
  verificationStatus: text('verification_status').notNull().default('pending'), // 'pending' | 'verified' | 'rejected'
  isAvailable: boolean('is_available').notNull().default(true),
  currentAirport: text('current_airport').notNull().default('BOM'),
  ratingAvg: doublePrecision('rating_avg').notNull().default(4.85),
  completedTrips: integer('completed_trips').notNull().default(0),
  totalEarningsInr: integer('total_earnings_inr').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 4. Vehicles
export const vehicles = pgTable('vehicles', {
  id: serial('id').primaryKey(),
  driverId: integer('driver_id')
    .references(() => driverProfiles.id, { onDelete: 'cascade' })
    .notNull(),
  makeModel: text('make_model').notNull(),
  registrationNumber: text('registration_number').notNull().unique(),
  vehicleType: text('vehicle_type').notNull().default('sedan'), // 'sedan' | 'suv' | 'ev_sedan'
  seatCapacity: integer('seat_capacity').notNull().default(4),
  luggageCapacity: integer('luggage_capacity').notNull().default(4),
  color: text('color').notNull().default('Pearl White'),
  rcVerified: boolean('rc_verified').notNull().default(true),
  insuranceValidUntil: text('insurance_valid_until').notNull().default('2027-08-31'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 5. Flights
export const flights = pgTable('flights', {
  id: serial('id').primaryKey(),
  flightNumber: text('flight_number').notNull(),
  airline: text('airline').notNull(),
  originCity: text('origin_city').notNull(),
  destinationAirport: text('destination_airport').notNull(), // 'BOM', 'DEL', 'BLR', 'HYD'
  terminal: text('terminal').notNull().default('T2'),
  scheduledArrival: timestamp('scheduled_arrival').notNull(),
  estimatedBaggageMins: integer('estimated_baggage_mins').notNull().default(20),
  status: text('status').notNull().default('scheduled'), // 'scheduled' | 'landed' | 'delayed'
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 6. Ride Requests
export const rideRequests = pgTable('ride_requests', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  flightId: integer('flight_id').references(() => flights.id, { onDelete: 'set null' }),
  flightNumber: text('flight_number').notNull(),
  airportCode: text('airport_code').notNull().default('BOM'),
  terminal: text('terminal').notNull().default('T2'),
  arrivalTime: timestamp('arrival_time').notNull(),
  baggageMinutes: integer('baggage_minutes').notNull().default(20),
  destinationName: text('destination_name').notNull(),
  destinationArea: text('destination_area').notNull(),
  destinationLat: doublePrecision('destination_lat').notNull(),
  destinationLng: doublePrecision('destination_lng').notNull(),
  destinationPlaceId: text('destination_place_id').default(''),
  passengerCount: integer('passenger_count').notNull().default(1),
  maxWaitMinutes: integer('max_wait_minutes').notNull().default(35),
  splitPreference: text('split_preference').notNull().default('equal'),
  status: text('status').notNull().default('searching'), // 'searching' | 'matched' | 'cancelled'
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 7. Ride Groups
export const rideGroups = pgTable('ride_groups', {
  id: serial('id').primaryKey(),
  groupCode: text('group_code').notNull().unique(),
  airportCode: text('airport_code').notNull().default('BOM'),
  terminal: text('terminal').notNull().default('T2'),
  flightNumbers: text('flight_numbers').notNull(),
  corridorName: text('corridor_name').notNull(),
  pickupZone: text('pickup_zone').notNull(),
  estimatedPickupTime: timestamp('estimated_pickup_time').notNull(),
  driverId: integer('driver_id').references(() => driverProfiles.id, { onDelete: 'set null' }),
  vehicleId: integer('vehicle_id').references(() => vehicles.id, { onDelete: 'set null' }),
  maxSeats: integer('max_seats').notNull().default(4),
  occupiedSeats: integer('occupied_seats').notNull().default(1),
  totalFareInr: integer('total_fare_inr').notNull(),
  platformCommissionPct: doublePrecision('platform_commission_pct').notNull().default(12),
  driverEarningsInr: integer('driver_earnings_inr').notNull(),
  splitMethod: text('split_method').notNull().default('equal'), // 'equal' | 'distance'
  routeDistanceKm: doublePrecision('route_distance_km').notNull().default(22),
  routeDurationMins: integer('route_duration_mins').notNull().default(48),
  routeOverlapScore: integer('route_overlap_score').notNull().default(90),
  status: text('status').notNull().default('forming'), // 'forming' | 'driver_assigned' | 'driver_arriving' | 'in_progress' | 'completed' | 'cancelled'
  currentLat: doublePrecision('current_lat').notNull().default(19.0896),
  currentLng: doublePrecision('current_lng').notNull().default(72.8656),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 8. Ride Passengers
export const ridePassengers = pgTable('ride_passengers', {
  id: serial('id').primaryKey(),
  rideGroupId: integer('ride_group_id')
    .references(() => rideGroups.id, { onDelete: 'cascade' })
    .notNull(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  rideRequestId: integer('ride_request_id').references(() => rideRequests.id, { onDelete: 'set null' }),
  flightNumber: text('flight_number').notNull(),
  destinationName: text('destination_name').notNull(),
  destinationArea: text('destination_area').notNull(),
  destinationLat: doublePrecision('destination_lat').notNull(),
  destinationLng: doublePrecision('destination_lng').notNull(),
  dropOrder: integer('drop_order').notNull().default(1),
  passengerCount: integer('passenger_count').notNull().default(1),
  soloFareEstimateInr: integer('solo_fare_estimate_inr').notNull(),
  sharedFareInr: integer('shared_fare_inr').notNull(),
  savingsInr: integer('savings_inr').notNull(),
  directDistanceKm: doublePrecision('direct_distance_km').notNull().default(16),
  detourMinutes: integer('detour_minutes').notNull().default(5),
  boardingStatus: text('boarding_status').notNull().default('confirmed'), // 'confirmed' | 'boarded' | 'dropped' | 'cancelled'
  joinedAt: timestamp('joined_at').defaultNow().notNull(),
});

// 9. Bookings
export const bookings = pgTable('bookings', {
  id: serial('id').primaryKey(),
  bookingRef: text('booking_ref').notNull().unique(),
  rideGroupId: integer('ride_group_id')
    .references(() => rideGroups.id, { onDelete: 'cascade' })
    .notNull(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  passengerCount: integer('passenger_count').notNull().default(1),
  fareAmountInr: integer('fare_amount_inr').notNull(),
  soloEstimateInr: integer('solo_estimate_inr').notNull(),
  savingsInr: integer('savings_inr').notNull(),
  commissionInr: integer('commission_inr').notNull(),
  splitMethod: text('split_method').notNull().default('equal'),
  status: text('status').notNull().default('confirmed'), // 'confirmed' | 'driver_assigned' | 'in_progress' | 'completed' | 'cancelled'
  cancellationReason: text('cancellation_reason').default(''),
  shareToken: text('share_token').notNull().unique(),
  sosTriggered: boolean('sos_triggered').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 10. Payments
export const payments = pgTable('payments', {
  id: serial('id').primaryKey(),
  bookingId: integer('booking_id')
    .references(() => bookings.id, { onDelete: 'cascade' })
    .notNull(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  amountInr: integer('amount_inr').notNull(),
  method: text('method').notNull().default('upi_demo'), // 'upi_demo' | 'card_demo' | 'wallet_demo'
  status: text('status').notNull().default('simulated_paid'), // 'simulated_paid' | 'pending' | 'refunded'
  transactionRef: text('transaction_ref').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 11. Reviews
export const reviews = pgTable('reviews', {
  id: serial('id').primaryKey(),
  bookingId: integer('booking_id')
    .references(() => bookings.id, { onDelete: 'cascade' })
    .notNull(),
  rideGroupId: integer('ride_group_id')
    .references(() => rideGroups.id, { onDelete: 'cascade' })
    .notNull(),
  reviewerId: integer('reviewer_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  driverId: integer('driver_id').references(() => driverProfiles.id, { onDelete: 'set null' }),
  rating: integer('rating').notNull(),
  punctualityRating: integer('punctuality_rating').notNull().default(5),
  safetyRating: integer('safety_rating').notNull().default(5),
  comment: text('comment').default(''),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 12. Notifications
export const notifications = pgTable('notifications', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  title: text('title').notNull(),
  message: text('message').notNull(),
  category: text('category').notNull().default('booking'), // 'match' | 'booking' | 'driver' | 'safety' | 'verification'
  isRead: boolean('is_read').notNull().default(false),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 13. Emergency Contacts
export const emergencyContacts = pgTable('emergency_contacts', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  name: text('name').notNull(),
  relationship: text('relationship').notNull(),
  phone: text('phone').notNull(),
  notifyOnTripStart: boolean('notify_on_trip_start').notNull().default(true),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 14. Safety & Fraud Reports (for Admin Fraud & Complaint Monitoring + SOS)
export const safetyReports = pgTable('safety_reports', {
  id: serial('id').primaryKey(),
  reporterId: integer('reporter_id')
    .references(() => users.id, { onDelete: 'cascade' })
    .notNull(),
  rideGroupId: integer('ride_group_id').references(() => rideGroups.id, { onDelete: 'set null' }),
  reportType: text('report_type').notNull().default('complaint'), // 'sos' | 'complaint' | 'fraud_flag'
  severity: text('severity').notNull().default('medium'), // 'low' | 'medium' | 'high'
  summary: text('summary').notNull(),
  status: text('status').notNull().default('open'), // 'open' | 'investigating' | 'resolved'
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// 15. Platform Config (Configurable matching engine & commission parameters)
export const platformConfig = pgTable('platform_config', {
  id: serial('id').primaryKey(),
  commissionPct: doublePrecision('commission_pct').notNull().default(12),
  maxDetourRatio: doublePrecision('max_detour_ratio').notNull().default(0.38),
  maxWaitMinutes: integer('max_wait_minutes').notNull().default(40),
  maxArrivalWindowMins: integer('max_arrival_window_mins').notNull().default(45),
  baseAirportFareInr: integer('base_airport_fare_inr').notNull().default(180),
  perKmRateInr: integer('per_km_rate_inr').notNull().default(24),
  updatedAt: timestamp('updated_at').defaultNow().notNull(),
});

// Relations
export const usersRelations = relations(users, ({ one, many }) => ({
  passengerProfile: one(passengerProfiles, {
    fields: [users.id],
    references: [passengerProfiles.userId],
  }),
  driverProfile: one(driverProfiles, {
    fields: [users.id],
    references: [driverProfiles.userId],
  }),
  bookings: many(bookings),
  emergencyContacts: many(emergencyContacts),
  notifications: many(notifications),
}));

export const driverProfilesRelations = relations(driverProfiles, ({ one, many }) => ({
  user: one(users, {
    fields: [driverProfiles.userId],
    references: [users.id],
  }),
  vehicles: many(vehicles),
  rideGroups: many(rideGroups),
}));

export const rideGroupsRelations = relations(rideGroups, ({ one, many }) => ({
  driver: one(driverProfiles, {
    fields: [rideGroups.driverId],
    references: [driverProfiles.id],
  }),
  vehicle: one(vehicles, {
    fields: [rideGroups.vehicleId],
    references: [vehicles.id],
  }),
  passengers: many(ridePassengers),
  bookings: many(bookings),
}));

export const ridePassengersRelations = relations(ridePassengers, ({ one }) => ({
  rideGroup: one(rideGroups, {
    fields: [ridePassengers.rideGroupId],
    references: [rideGroups.id],
  }),
  user: one(users, {
    fields: [ridePassengers.userId],
    references: [users.id],
  }),
}));

export const bookingsRelations = relations(bookings, ({ one }) => ({
  rideGroup: one(rideGroups, {
    fields: [bookings.rideGroupId],
    references: [rideGroups.id],
  }),
  user: one(users, {
    fields: [bookings.userId],
    references: [users.id],
  }),
}));
