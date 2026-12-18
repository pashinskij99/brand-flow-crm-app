import {
  Injectable,
  Logger,
} from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

@Injectable()
export class OptionalJwtAuthGuard extends AuthGuard('jwt') {
  private readonly logger = new Logger(OptionalJwtAuthGuard.name);

  handleRequest(err: any, user: any, info: any) {
    // If no token was provided, return null (anonymous request)
    if (!user && info?.name === 'TokenExpiredError') {
      this.logger.warn('JWT token expired during optional authentication');
      return null;
    }

    if (!user && info?.name === 'JsonWebTokenError') {
      this.logger.warn('Invalid JWT token during optional authentication');
      return null;
    }

    if (err || !user) {
      return null;
    }

    return user;
  }
}
