import { Request, Response, NextFunction } from 'express';
import { DecodedIdToken } from 'firebase-admin/auth';
import { eq } from 'drizzle-orm';
import { adminAuth } from '../lib/firebase-admin.ts';
import { db } from '../db/index.ts';
import { users, passengerProfiles } from '../db/schema.ts';

export const OWNER_ADMIN_EMAIL = 'tejasgurav714@gmail.com';

export interface DbUser {
  id: number;
  uid: string;
  email: string;
  fullName: string;
  phone: string | null;
  role: string;
  avatarUrl: string | null;
  verificationStatus: string;
  govtIdType: string | null;
  govtIdLast4: string | null;
  privacySharePhone: boolean;
  privacyLiveLocationConsent: boolean;
}

export interface AuthRequest extends Request {
  firebaseUser?: DecodedIdToken;
  dbUser?: DbUser;
}

export async function syncFirebaseUser(decoded: DecodedIdToken): Promise<DbUser> {
  const email = decoded.email || `${decoded.uid}@flypool.local`;
  const fullName = decoded.name || email.split('@')[0] || 'FLYPOOL Traveller';
  const avatarUrl = decoded.picture || '';
  const isInitialAdmin = email.toLowerCase() === OWNER_ADMIN_EMAIL.toLowerCase();

  try {
    const existing = await db
      .select()
      .from(users)
      .where(eq(users.uid, decoded.uid))
      .limit(1);

    if (existing.length > 0) {
      const userRow = existing[0];
      if (isInitialAdmin && userRow.role !== 'admin') {
        const updated = await db
          .update(users)
          .set({ role: 'admin', verificationStatus: 'verified' })
          .where(eq(users.id, userRow.id))
          .returning();
        return updated[0];
      }
      return userRow;
    }

    const inserted = await db
      .insert(users)
      .values({
        uid: decoded.uid,
        email,
        fullName,
        avatarUrl,
        role: isInitialAdmin ? 'admin' : 'passenger',
        verificationStatus: isInitialAdmin ? 'verified' : 'unverified',
      })
      .onConflictDoUpdate({
        target: users.uid,
        set: { email },
      })
      .returning();

    const createdUser = inserted[0];

    await db
      .insert(passengerProfiles)
      .values({
        userId: createdUser.id,
        frequentAirport: 'BOM',
        preferredSplitMethod: 'equal',
        maxWaitMinutes: 35,
      })
      .onConflictDoNothing();

    return createdUser;
  } catch (error) {
    console.error('Database user sync failed:', error);
    throw new Error('Failed to synchronize user account.', { cause: error });
  }
}

export const requireAuth = async (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return res.status(401).json({ error: 'Authentication required. Please sign in.' });
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return res.status(401).json({ error: 'Authentication token is missing.' });
  }

  try {
    const decodedToken = await adminAuth.verifyIdToken(token);
    req.firebaseUser = decodedToken;
    req.dbUser = await syncFirebaseUser(decodedToken);
    next();
  } catch (error) {
    console.error('Token verification failed:', error);
    return res.status(401).json({ error: 'Invalid or expired authentication session.' });
  }
};

export const requireAdmin = (
  req: AuthRequest,
  res: Response,
  next: NextFunction
) => {
  if (!req.dbUser || req.dbUser.role !== 'admin') {
    return res.status(403).json({ error: 'Administrator privileges required.' });
  }
  next();
};
