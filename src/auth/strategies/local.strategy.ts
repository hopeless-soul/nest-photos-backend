import { Strategy } from 'passport-local';
import { PassportStrategy } from '@nestjs/passport';
import { Injectable, UnauthorizedException } from "@nestjs/common";
import { Request } from 'express';
import { AuthService } from "../auth.service";

@Injectable()
export class LocalStrategy extends PassportStrategy(Strategy) {
    constructor(
        private authService: AuthService
    ) {
        super({
            usernameField: 'identifier',
            passReqToCallback: true,
        });
    }

    // Normalize email/username into a single 'identifier' field before passport
    // checks for it, so both { email, password } and { username, password } work.
    authenticate(req: Request, options?: any) {
        const body = (req as any).body;
        body.identifier = body.identifier || body.email || body.username;
        // @ts-ignore
        super.authenticate(req, options);
    }

    async validate(_req: Request, identifier: string, password: string) {
        const user = await this.authService.validateUser(identifier, password);

        if (!user) {
            throw new UnauthorizedException();
        }
        return user;
    }
}