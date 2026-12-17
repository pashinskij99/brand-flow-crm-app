export interface AuthenticatedUser {
  id: string;
  email: string;
  role: string;
  isEmailVerified: boolean;
}

export interface TokenPayload {
  sub: string;
  type: 'access' | 'refresh';
  jti?: string;
}

export interface Tokens {
  accessToken: string;
  refreshToken: string;
}
