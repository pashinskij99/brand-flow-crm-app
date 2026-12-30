import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';
import { ValidationPipe } from '@nestjs/common';
import cookieParser from 'cookie-parser';
import helmet from 'helmet';
import { CsrfMiddleware } from './common/security/csrf/csrf.middleware.js';
import { Request, Response, NextFunction } from 'express';
import session from 'express-session';
import { ConfigService } from '@nestjs/config';
import { HttpExceptionFilter } from './common/filters/http-exception.filter.js';
import { OauthSessionStore } from './common/security/session/oauth-session-store.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);

  app.enableShutdownHooks();
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  app.useGlobalFilters(new HttpExceptionFilter());
  app.use(cookieParser());

  const configService = app.get(ConfigService);

  // BF-058: shared PostgreSQL OAuth session store across workers.
  // Fail closed: if the store cannot be created, bootstrap fails and no
  // application session is ever issued without verified state.
  const oauthSessionStore = app.get(OauthSessionStore);

  app.use(
    session({
      name: 'oauth_session',
      secret: configService.getOrThrow<string>('SESSION_SECRET'),
      store: oauthSessionStore.getStore(),
      resave: false,
      saveUninitialized: false,
      cookie: {
        httpOnly: true,
        secure: configService.get('NODE_ENV') === 'production',
        sameSite: 'lax',
        maxAge: 10 * 60 * 1000,
      },
    }),
  );

  // Security headers
  app.use(helmet());
  app.use(
    helmet.hsts({ maxAge: 31536000, includeSubDomains: true, preload: true }),
  );
  app.use(
    helmet.contentSecurityPolicy({
      directives: {
        defaultSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:', 'https:'],
        scriptSrc: ["'self'"],
        connectSrc: [
          "'self'",
          process.env.FRONTEND_URL ?? 'http://localhost:3001',
        ],
      },
    }),
  );

  // CSRF middleware for state-changing requests
  const csrfMiddleware = new CsrfMiddleware();
  app.use((req: Request, res: Response, next: NextFunction) =>
    csrfMiddleware.use(req, res, next),
  );

  app.enableCors({
    origin: process.env.FRONTEND_URL ?? 'http://localhost:3001',
    credentials: true,
  });

  await app.listen(process.env.PORT ?? 3000);
}
await bootstrap();
