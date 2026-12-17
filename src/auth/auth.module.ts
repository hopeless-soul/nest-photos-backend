import { Module } from '@nestjs/common';
import { AuthService } from './auth.service';
import { JwtModule } from '@nestjs/jwt';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { authConfig } from './auth.config';
import { PassportModule } from '@nestjs/passport';
import { AuthController } from './auth.controller';
import { LocalStrategy } from './strategies/local.strategy';
import { JwtStrategy } from './strategies/jwt.strategy';
import { RolesGuard } from '../common/guards/roles.guard';
import { OptionalJwtGuard } from '../common/guards/optional-jwt.guard';
import { UsersModule } from '../users/users.module';

@Module({
  imports: [
    UsersModule,
    PassportModule,
    JwtModule.registerAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: authConfig,
    }),
  ],
  providers: [AuthService, LocalStrategy, JwtStrategy, RolesGuard, OptionalJwtGuard],
  controllers: [AuthController],
  exports: [RolesGuard, OptionalJwtGuard, JwtModule],
})
export class AuthModule { }
