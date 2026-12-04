import { Injectable } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

/**
 * Public routes that may also be called by a signed-in user (the website quote
 * form, for example) use this guard: a valid token identifies the company, and
 * a missing or invalid token simply leaves the request anonymous. Ownership is
 * never taken from the request body.
 */
@Injectable()
export class OptionalJwtAuthGuard extends AuthGuard('jwt') {
  handleRequest(_err: any, user: any) {
    return user || null;
  }
}
