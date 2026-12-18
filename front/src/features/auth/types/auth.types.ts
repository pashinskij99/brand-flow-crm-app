export interface AuthenticatedUser {
  id: string;
  email: string;
  role: string;
  isEmailVerified: boolean;
}

export interface RegisterRequest {
  email: string;
  password: string;
  firstName: string;
  lastName: string;
  brandName: string;
}

export interface LoginRequest {
  email: string;
  password: string;
}

export interface ForgotPasswordDto {
  email: string;
}

export interface ResetPasswordDto {
  token: string;
  newPassword: string;
}

export interface AuthResponse {
  message: string;
}

export interface RegisterResponse extends AuthResponse {
  userId: string;
}

export interface LoginResponse {
  user: AuthenticatedUser;
}

export interface MeResponse {
  id: string;
  email: string;
  role: string;
  isEmailVerified: boolean;
}
