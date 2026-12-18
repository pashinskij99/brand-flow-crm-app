import {
  Injectable,
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Logger,
  SetMetadata,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';

const BRAND_ROLES_KEY = 'brand_roles';

export const BrandRoles = (...roles: string[]) =>
  SetMetadata(BRAND_ROLES_KEY, roles);

@Injectable()
export class BrandAuthGuard implements CanActivate {
  private readonly logger = new Logger(BrandAuthGuard.name);

  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const requiredRoles = this.reflector.get<string[]>(
      BRAND_ROLES_KEY,
      context.getHandler(),
    );

    const request = context.switchToHttp().getRequest();
    const user = request.user as any;

    if (!user) {
      throw new ForbiddenException('Authentication required');
    }

    // Identify the requested brand from the request context.
    // Support brandId from route params, query, or body.
    const brandId =
      request.params?.brandId ||
      request.query?.brandId ||
      request.body?.brandId;

    if (!brandId) {
      throw new ForbiddenException('Brand context is required');
    }

    // Verify that the authenticated user belongs to that brand.
    const membership = user.memberships?.find(
      (m: any) => m.brandId === brandId,
    );

    if (!membership) {
      this.logger.warn(
        `User ${user.id} attempted to access brand ${brandId} without membership`,
      );
      throw new ForbiddenException('Access to this brand is not authorized');
    }

    // Verify that the membership permits the requested operation.
    if (requiredRoles && !requiredRoles.includes(membership.role)) {
      this.logger.warn(
        `User ${user.id} with role ${membership.role} in brand ${brandId} attempted to access ${requiredRoles.join(', ')} endpoint`,
      );
      throw new ForbiddenException('Insufficient permissions for this brand');
    }

    // Attach the authorized brand membership to the request for downstream use.
    request.brand = {
      id: brandId,
      role: membership.role,
    };

    return true;
  }
}
