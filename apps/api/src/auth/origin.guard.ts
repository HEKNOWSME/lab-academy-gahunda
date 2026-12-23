import { Injectable, type CanActivate, type ExecutionContext } from '@nestjs/common';

/** Prototype: a page of any site may act with a visitor's cookie. Lab 15 looks where a request comes from. */
@Injectable()
export class OriginGuard implements CanActivate {
  canActivate(_context: ExecutionContext): boolean {
    return true;
  }
}
