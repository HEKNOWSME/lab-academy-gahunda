import { createParamDecorator, SetMetadata, type ExecutionContext } from '@nestjs/common';
import type { NodeRequest } from '@nestjs/platform-node';
import type { Permission, Role } from '@gahunda/contract';

export type Access = { kind: 'public' } | { kind: 'signed-in' } | { kind: 'can'; permission: Permission };
export const ACCESS = 'gahunda:access';

/** Anyone. */
export const Public = () => SetMetadata(ACCESS, { kind: 'public' } satisfies Access);
/** Anyone with an account. */
export const SignedIn = () => SetMetadata(ACCESS, { kind: 'signed-in' } satisfies Access);
/** Someone whose role in the business of this route (`:business`) has the permission. */
export const Can = (permission: Permission) => SetMetadata(ACCESS, { kind: 'can', permission } satisfies Access);

export interface SignedInUser {
  id: string;
  email: string;
  name: string;
  memberships: { businessId: string; role: Role; business: { slug: string; name: string } }[];
}
/** The business a staff request acts for. It comes from the session's membership, never from the body. */
export interface Tenant {
  businessId: string;
  slug: string;
  role: Role;
}
export type AppRequest = NodeRequest & { user?: SignedInUser; tenant?: Tenant };

function required<T>(value: T | undefined, what: string): T {
  // A programming mistake (a route without its access decorator), so a 500 and not a 401.
  if (!value) throw new Error(`${what} is only set on routes with @SignedIn() or @Can()`);
  return value;
}
export const CurrentUser = createParamDecorator((_: unknown, ctx: ExecutionContext) => required(ctx.switchToHttp().getRequest<AppRequest>().user, '@CurrentUser()'));
export const CurrentTenant = createParamDecorator((_: unknown, ctx: ExecutionContext) => required(ctx.switchToHttp().getRequest<AppRequest>().tenant, '@CurrentTenant()'));
