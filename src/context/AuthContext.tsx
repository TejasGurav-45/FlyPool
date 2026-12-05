import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged, signInWithPopup, signOut, User as FirebaseUser } from 'firebase/auth';
import { auth, googleAuthProvider } from '../lib/firebase.ts';

export interface UserProfile {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  phone: string | null;
  role: 'passenger' | 'driver' | 'admin' | string;
  avatarUrl: string | null;
  verificationStatus: string;
  govtIdType: string | null;
  govtIdLast4: string | null;
  privacySharePhone: boolean;
  privacyLiveLocationConsent: boolean;
}

export interface PassengerProfileData {
  id: number;
  preferredSplitMethod: 'equal' | 'distance';
  maxWaitMinutes: number;
  preferredGenderPool: string;
  frequentAirport: string;
  ratingAvg: number;
  totalTrips: number;
  totalSavedInr: number;
  flightTicketVerified: boolean;
  pnrReference: string | null;
}

export interface DriverProfileData {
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
}

export interface VehicleData {
  id: number;
  makeModel: string;
  registrationNumber: string;
  vehicleType: string;
  seatCapacity: number;
  luggageCapacity: number;
  color: string;
  rcVerified: boolean;
  insuranceValidUntil: string;
}

export interface EmergencyContactData {
  id: number;
  name: string;
  relationship: string;
  phone: string;
  notifyOnTripStart: boolean;
}

export interface NotificationData {
  id: number;
  title: string;
  message: string;
  category: string;
  isRead: boolean;
  createdAt: string;
}

interface AuthContextValue {
  firebaseUser: FirebaseUser | null;
  user: UserProfile | null;
  passengerProfile: PassengerProfileData | null;
  driverProfile: DriverProfileData | null;
  vehicles: VehicleData[];
  emergencyContacts: EmergencyContactData[];
  notifications: NotificationData[];
  loading: boolean;
  authError: string | null;
  signInWithGoogle: () => Promise<boolean>;
  logout: () => Promise<void>;
  refreshProfile: () => Promise<void>;
  apiFetch: <T = unknown>(url: string, options?: RequestInit) => Promise<T>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [firebaseUser, setFirebaseUser] = useState<FirebaseUser | null>(null);
  const [user, setUser] = useState<UserProfile | null>(null);
  const [passengerProfile, setPassengerProfile] = useState<PassengerProfileData | null>(null);
  const [driverProfile, setDriverProfile] = useState<DriverProfileData | null>(null);
  const [vehicles, setVehicles] = useState<VehicleData[]>([]);
  const [emergencyContacts, setEmergencyContacts] = useState<EmergencyContactData[]>([]);
  const [notifications, setNotifications] = useState<NotificationData[]>([]);
  const [loading, setLoading] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const tokenRef = useRef<string | null>(null);

  const getToken = useCallback(async (fbUser: FirebaseUser | null): Promise<string | null> => {
    if (!fbUser) {
      tokenRef.current = null;
      return null;
    }
    const token = await fbUser.getIdToken();
    tokenRef.current = token;
    return token;
  }, []);

  const apiFetch = useCallback(
    async <T = unknown>(url: string, options: RequestInit = {}): Promise<T> => {
      const currentFb = auth.currentUser;
      const token = currentFb ? await getToken(currentFb) : tokenRef.current;
      const headers = new Headers(options.headers || {});
      if (!headers.has('Content-Type') && options.body) {
        headers.set('Content-Type', 'application/json');
      }
      if (token) {
        headers.set('Authorization', `Bearer ${token}`);
      }

      const res = await fetch(url, { ...options, headers });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error((data as { error?: string }).error || `Request failed (${res.status})`);
      }
      return data as T;
    },
    [getToken]
  );

  const loadBackendProfile = useCallback(
    async (fbUser: FirebaseUser) => {
      try {
        await getToken(fbUser);
        const data = await apiFetch<{
          user: UserProfile;
          passengerProfile: PassengerProfileData | null;
          driverProfile: DriverProfileData | null;
          vehicles: VehicleData[];
          emergencyContacts: EmergencyContactData[];
          notifications: NotificationData[];
        }>('/api/me');
        setUser(data.user);
        setPassengerProfile(data.passengerProfile);
        setDriverProfile(data.driverProfile);
        setVehicles(data.vehicles || []);
        setEmergencyContacts(data.emergencyContacts || []);
        setNotifications(data.notifications || []);
        setAuthError(null);
      } catch (err) {
        console.error('Failed to hydrate user profile:', err);
        setAuthError(err instanceof Error ? err.message : 'Unable to sync account.');
      }
    },
    [apiFetch, getToken]
  );

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (fbUser) => {
      setFirebaseUser(fbUser);
      if (fbUser) {
        await loadBackendProfile(fbUser);
      } else {
        tokenRef.current = null;
        setUser(null);
        setPassengerProfile(null);
        setDriverProfile(null);
        setVehicles([]);
        setEmergencyContacts([]);
        setNotifications([]);
      }
      setLoading(false);
    });
    return () => unsubscribe();
  }, [loadBackendProfile]);

  const signInWithGoogle = useCallback(async () => {
    setAuthError(null);
    try {
      const result = await signInWithPopup(auth, googleAuthProvider);
      await loadBackendProfile(result.user);
      return true;
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Google Sign-In failed.';
      if (!message.includes('popup-closed-by-user')) {
        setAuthError('Could not complete Google Sign-In. Please allow popups and try again.');
      }
      return false;
    }
  }, [loadBackendProfile]);

  const logout = useCallback(async () => {
    await signOut(auth);
    tokenRef.current = null;
    setUser(null);
  }, []);

  const refreshProfile = useCallback(async () => {
    if (auth.currentUser) {
      await loadBackendProfile(auth.currentUser);
    }
  }, [loadBackendProfile]);

  return (
    <AuthContext.Provider
      value={{
        firebaseUser,
        user,
        passengerProfile,
        driverProfile,
        vehicles,
        emergencyContacts,
        notifications,
        loading,
        authError,
        signInWithGoogle,
        logout,
        refreshProfile,
        apiFetch,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
