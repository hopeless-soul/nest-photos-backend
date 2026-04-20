import { Controller, Get, Post, Request, UseGuards } from '@nestjs/common';
import { AuthService } from './auth.service';
import { AuthGuard } from '@nestjs/passport';
import { CurrentUser } from './decorators/user.decorator';
import type { JwtPayload } from './interfaces/jwt-payload.interface';

@Controller('auth')
export class AuthController {
    constructor(
        private authService: AuthService
    ) {}

    @UseGuards(AuthGuard('local')) // Используем стратегию local для этого маршрута -> передаст юзера в req.user
    @Post('login')
    async login(@Request() req) {
        return this.authService.login(req.user) // выдаем токен
    }

    @UseGuards(AuthGuard('jwt')) // проверяем токен // поменять на -> JwtAuthGuard
    @Get('profile')
    getProfile(@CurrentUser() user: JwtPayload) {
        return user; // если токен валидный, то в req.user будет юзер из стратегии JwtStrategy
    }
}
