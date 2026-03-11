import { Injectable } from "@nestjs/common";
import { PassportStrategy } from "@nestjs/passport";
import { ExtractJwt, Strategy } from "passport-jwt";

@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy, 'jwt') {
    constructor() {
        super({
            jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
            ignoreExpiration: false,
            secretOrKey: process.env.JWT_SECRET || 'mm8wydRCddmOIpu0aEpMHttdwzdQvx8iUZW6eGujduK', // В реальном проекте — только из .env!
        });
    }

    async validate(payload: any) {
        // payload — это расшифрованный JWT. Тут обычно id юзера и роли.
        return {
            userId: payload.sub,
            email: payload.email,
            username: payload.username,
            roles: payload.roles,
        }
    }
}