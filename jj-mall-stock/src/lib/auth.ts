import crypto from 'crypto';
import jwt from 'jsonwebtoken';
import { cookies } from 'next/headers';

const globalForAuth = globalThis as unknown as { __ephemeralJwtSecret?: string };

function getJwtSecret(): string {
  const envSecret = process.env.JWT_SECRET;
  if (envSecret && envSecret.trim().length > 0) {
    return envSecret;
  }
  if (process.env.NODE_ENV === 'production') {
    throw new Error('JWT_SECRET environment variable is required in production');
  }
  if (!globalForAuth.__ephemeralJwtSecret) {
    globalForAuth.__ephemeralJwtSecret = crypto.randomBytes(32).toString('hex');
  }
  return globalForAuth.__ephemeralJwtSecret;
}

export interface UserPayload {
  id: number;
  username: string;
  name: string;
  role: 'ADMIN' | 'STAFF';
}

export function signToken(payload: UserPayload): string {
  return jwt.sign(payload, getJwtSecret(), { algorithm: 'HS256', expiresIn: '7d' });
}

export function verifyToken(token: string): UserPayload | null {
  try {
    return jwt.verify(token, getJwtSecret(), { algorithms: ['HS256'] }) as UserPayload;
  } catch {
    return null;
  }
}

export async function getSession(): Promise<UserPayload | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get('token')?.value;
  if (!token) return null;
  return verifyToken(token);
}
