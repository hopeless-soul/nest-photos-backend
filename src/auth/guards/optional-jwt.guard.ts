import { Injectable, ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { JsonWebTokenError } from '@nestjs/jwt';
import { AuthGuard } from '@nestjs/passport';
import { JwtPayload } from '../interfaces/jwt-payload.interface';

@Injectable()
export class OptionalJwtGuard extends AuthGuard('jwt') {
  handleRequest(err: any, user: any, info: any, context?: ExecutionContext) {
    // if the token is invalid, throw an error
    if (info instanceof JsonWebTokenError) throw new UnauthorizedException();
    // don't throw if no token — just return null
    return user || null;
  }
}