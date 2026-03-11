import { Injectable } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { UsersService } from 'src/users/users.service';
import * as bcrypt from 'bcrypt';

@Injectable()
export class AuthService {
    constructor(
        private usersService: UsersService,
        private jwtService: JwtService
    ) {}

    // Validates user credentials
    async validateUser(email: string, password: string): Promise<any> {     
        const user = await this.usersService.findOneByEmail(email);
        if (user && await bcrypt.compare(password, user.password)) {
            const { password, ...result } = user;
            return result;
        }
        return null;
    }

    // Issues JWT token
    async login(user: any): Promise<any> {
        const payload = {
            sub: user.id,
            email: user.email,
            username: user.username,
            roles: user.roles,
        }
        return {
            access_token: this.jwtService.sign(payload),
        }
    } 
}
