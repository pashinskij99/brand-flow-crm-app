import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Resend } from 'resend';

const DEV_FRONTEND_URL = 'http://localhost:3001';

@Injectable()
export class EmailService {
  private readonly logger = new Logger(EmailService.name);
  private readonly resend: Resend;

  constructor(private readonly configService: ConfigService) {
    const apiKey = this.configService.get<string>('RESEND_API_KEY');
    this.resend = new Resend(apiKey);
  }

  /**
   * Resolves the trusted frontend origin for email links.
   *
   * - Explicitly configured FRONTEND_URL wins (trailing slashes stripped).
   * - Non-production without configuration falls back to the local
   *   development frontend port.
   * - Production without configuration is a hard failure: links must
   *   never silently point at localhost. The origin is never derived
   *   from request headers.
   */
  private resolveFrontendOrigin(): string {
    const configured = this.configService.get<string>('FRONTEND_URL');
    if (configured) {
      return configured.replace(/\/+$/, '');
    }
    if (process.env.NODE_ENV === 'production') {
      throw new Error('FRONTEND_URL is not configured');
    }
    return DEV_FRONTEND_URL;
  }

  /** Builds a token link to a live frontend page with encoded tokens. */
  private buildFrontendLink(path: string, token: string): string {
    const origin = this.resolveFrontendOrigin();
    return `${origin}${path}?token=${encodeURIComponent(token)}`;
  }

  async sendVerificationEmail(
    to: string,
    firstName: string,
    token: string,
  ): Promise<void> {
    const verifyUrl = this.buildFrontendLink('/auth/verify-email', token);

    try {
      const { error } = await this.resend.emails.send({
        from: 'BrandFlow <onboarding@resend.dev>',
        to,
        subject: 'Verify your email address',
        html: `
          <h2>Hello ${firstName},</h2>
          <p>Welcome to BrandFlow! Please verify your email address by clicking the button below:</p>
          <a href="${verifyUrl}" style="background-color: #4f46e5; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; display: inline-block;">Verify Email</a>
          <p>This link will expire in 24 hours.</p>
          <p>If you didn't sign up for BrandFlow, you can ignore this email.</p>
        `,
      });
      if (error) {
        throw new Error(
          `Resend API error: ${error.name} ${error.message ?? ''}`.trim(),
        );
      }
    } catch (error) {
      this.logger.error('Failed to send verification email', error);
      throw error;
    }
  }

  async sendPasswordResetEmail(
    to: string,
    firstName: string,
    token: string,
  ): Promise<void> {
    const resetUrl = this.buildFrontendLink('/auth/reset-password', token);
    const ttlMinutes = this.configService.get<string>(
      'PASSWORD_RESET_TOKEN_TTL_MINUTES',
      '60',
    );

    try {
      const { error } = await this.resend.emails.send({
        from: 'BrandFlow <onboarding@resend.dev>',
        to,
        subject: 'Reset your BrandFlow password',
        html: `
          <h2>Hello ${firstName},</h2>
          <p>You requested a password reset for your BrandFlow account.</p>
          <p>Click the button below to reset your password:</p>
          <a href="${resetUrl}" style="background-color: #4f46e5; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; display: inline-block;">Reset Password</a>
          <p>This link will expire in ${ttlMinutes} minutes.</p>
          <p>If you didn't request this reset, you can ignore this email. Your password will not be changed.</p>
        `,
      });
      if (error) {
        throw new Error(
          `Resend API error: ${error.name} ${error.message ?? ''}`.trim(),
        );
      }
    } catch (error) {
      this.logger.error('Failed to send password reset email', error);
      throw error;
    }
  }

  async sendInvitationEmail(
    to: string,
    firstName: string,
    brandName: string,
    role: string,
    token: string,
  ): Promise<void> {
    const origin = new URL(this.configService.getOrThrow<string>('FRONTEND_URL'));
    if (origin.protocol !== 'https:' &&
        !(process.env.NODE_ENV !== 'production' && origin.protocol === 'http:')) {
      throw new Error('Invalid invitation origin');
    }
    const inviteUrl = new URL('/invite/' + encodeURIComponent(token), origin).href;
    const escapeHtml = (value: string) => value.replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;').replaceAll('>', '&gt;');
    const ttlMinutes = this.configService.get<string>(
      'INVITE_TOKEN_TTL_MINUTES',
      '10080',
    );

    try {
      const { error } = await this.resend.emails.send({
        from: 'BrandFlow <onboarding@resend.dev>',
        to,
        subject: `You've been invited to join ${brandName} on BrandFlow`,
        html: `
          <h2>Hello ${escapeHtml(firstName)},</h2>
          <p>You've been invited to join <strong>${escapeHtml(brandName)}</strong> on BrandFlow as a <strong>${role}</strong>.</p>
          <p>Click the button below to accept the invitation:</p>
          <a href="${inviteUrl}" style="background-color: #4f46e5; color: white; padding: 12px 24px; text-decoration: none; border-radius: 6px; display: inline-block;">Accept Invitation</a>
          <p>This invitation will expire in ${ttlMinutes} minutes.</p>
          <p>If you didn't expect this invitation, you can ignore this email.</p>
        `,
      });
      if (error) {
        throw new Error(
          `Resend API error: ${error.name} ${error.message ?? ''}`.trim(),
        );
      }
    } catch (error) {
      this.logger.error('Failed to send invitation email');
      throw error;
    }
  }
}
