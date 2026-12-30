import { AuthGuard } from '@nestjs/passport';

/**
 * Guard for the restricted email verification session. Only accepts the
 * dedicated verification token (see VerificationStrategy); regular
 * access tokens are rejected because they are signed with a different
 * secret and carry a different type.
 */
export class VerificationAuthGuard extends AuthGuard('verification') {}
