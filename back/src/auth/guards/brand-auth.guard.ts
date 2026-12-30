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

    // The route parameter is the only authoritative brand context
    // (BF-007). Query and body values can never select a different
    // tenant: a conflicting value is rejected before any side effect.
    const routeBrandId = request.params?.brandId;

    if (!routeBrandId) {
      throw new ForbiddenException('Brand context is required');
    }

    const queryBrandId = request.query?.brandId;
    const bodyBrandId = request.body?.brandId;
    if (
      (queryBrandId !== undefined && queryBrandId !== routeBrandId) ||
      (bodyBrandId !== undefined && bodyBrandId !== routeBrandId)
    ) {
      this.logger.warn(
        `User ${user.id} presented a conflicting brand context for brand ${routeBrandId}`,
      );
      throw new ForbiddenException('Conflicting brand context');
    }

    // Verify that the authenticated user belongs to the route brand,
    // using the membership attached by the verified JWT identity.
    const membership = user.memberships?.find(
      (m: any) => m.brandId === routeBrandId,
    );

    if (!membership) {
      this.logger.warn(
        `User ${user.id} attempted to access brand ${routeBrandId} without membership`,
      );
      throw new ForbiddenException('Access to this brand is not authorized');
    }

    // Verify that the membership permits the requested operation.
    if (requiredRoles && !requiredRoles.includes(membership.role)) {
      this.logger.warn(
        `User ${user.id} with role ${membership.role} in brand ${routeBrandId} attempted to access ${requiredRoles.join(', ')} endpoint`,
      );
      throw new ForbiddenException('Insufficient permissions for this brand');
    }

    // Attach the authorized brand membership to the request for
    // downstream use; services must scope on this verified context.
    request.brand = {
      id: routeBrandId,
      role: membership.role,
    };

    return true;
  }
}
