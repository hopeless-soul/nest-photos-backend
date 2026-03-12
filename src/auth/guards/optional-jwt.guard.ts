import { Injectable, ExecutionContext, UnauthorizedException } from '@nestjs/common';
import { JsonWebTokenError } from '@nestjs/jwt';
import { AuthGuard } from '@nestjs/passport';

@Injectable()
export class OptionalJwtGuard extends AuthGuard('jwt') {
  handleRequest(err: any, user: any, info: any) {
    if (info instanceof JsonWebTokenError) throw new UnauthorizedException(); // if the token is invalid, throw an error 
    return user || null;  // don't throw if no token — just return null
  }
}
