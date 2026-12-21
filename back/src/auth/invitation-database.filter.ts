import { ArgumentsHost, Catch, ExceptionFilter, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import type { Response } from 'express';

// Driver error metadata can contain the entire rejected User or Invite row.
@Catch(Prisma.PrismaClientKnownRequestError, Prisma.PrismaClientUnknownRequestError)
export class InvitationDatabaseFilter implements ExceptionFilter {
  private readonly logger = new Logger(InvitationDatabaseFilter.name);

  catch(error: Error, host: ArgumentsHost) {
    const code = error instanceof Prisma.PrismaClientKnownRequestError
      ? error.code : 'unknown';
    this.logger.error(`Invitation database operation failed (${code})`);
    host.switchToHttp().getResponse<Response>().status(500).json({
      statusCode: 500,
      message: 'Internal server error',
    });
  }
}
