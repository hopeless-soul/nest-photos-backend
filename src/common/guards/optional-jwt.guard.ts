import { Injectable, ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { JsonWebTokenError } from '@nestjs/jwt';
import { AuthGuard } from '@nestjs/passport';

@Injectable()
export class OptionalJwtGuard extends AuthGuard('jwt') {
  handleRequest(err: any, user: any, info: any, context?: ExecutionContext) {
    if (info instanceof JsonWebTokenError) throw new UnauthorizedException();
    return user || null;
  }
}
