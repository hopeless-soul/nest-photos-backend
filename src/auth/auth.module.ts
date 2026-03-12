import { Module } from '@nestjs/common';
import { AuthService } from './auth.service';
import { JwtModule } from '@nestjs/jwt';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { authConfig } from './auth.config';
import { PassportModule } from '@nestjs/passport';
import { UsersModule } from 'src/users/users.module';
import { AuthController } from './auth.controller';
import { LocalStrategy } from './strategies/local.strategy';
import { JwtStrategy } from './strategies/jst.strategy';
import { RolesGuard } from './guards/roles.guard';
import { OptionalJwtGuard } from './guards/optional-jwt.guard';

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
  exports: [RolesGuard, OptionalJwtGuard],
})
export class AuthModule { }
