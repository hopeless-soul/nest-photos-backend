import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import * as bcrypt from 'bcrypt';
import { UsersService } from '../users/users.service';
import { JwtPayload } from './interfaces/jwt-payload.interface';

@Injectable()
export class AuthService {
    constructor(
        private usersService: UsersService,
        private jwtService: JwtService
    ) { }

    // Validates user credentials
    async validateUser(identifier: string, password: string): Promise<any> {
        const user = await this.usersService.findOneByIdentifier(identifier);
        if (user && user.isActive && await bcrypt.compare(password, user.password)) {
            return {
                userId: user.id,
                email: user.email,
                username: user.username,
                roles: user.roles
            };
        }
        return null;
    }

    // Issues JWT token
    async login(user: JwtPayload): Promise<any> {
        const payload = {
            sub: user.userId,
            email: user.email,
            username: user.username,
            roles: user.roles,
        }
        return {
            access_token: this.jwtService.sign(payload),
        }
    }
}
