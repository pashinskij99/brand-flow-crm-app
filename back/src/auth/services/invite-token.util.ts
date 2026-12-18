import { randomBytes, createHash } from 'node:crypto';

export interface InviteTokenPair {
  token: string;
  tokenHash: string;
}

export function generateInviteToken(): InviteTokenPair {
  const token = randomBytes(32).toString('hex');
  const tokenHash = createHash('sha256').update(token).digest('hex');
  return { token, tokenHash };
}

export function hashInviteToken(token: string): string {
  return createHash('sha256').update(token).digest('hex');
}
