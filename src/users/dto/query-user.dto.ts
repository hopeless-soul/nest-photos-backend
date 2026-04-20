import { IsOptional, IsString, IsDateString, IsEnum, IsUUID } from 'class-validator';
import { Transform } from 'class-transformer';
import { Role } from '../enums/role.enum';

export class QueryUserDto {
    @IsOptional() @IsUUID()
    id?: string;

    @IsOptional() @IsString()
    email?: string;

    @IsOptional() @IsString()
    username?: string;

    @IsOptional() @IsDateString()
    from?: string;

    @IsOptional() @IsDateString()
    to?: string;

    @IsOptional() @IsEnum(Role)
    role?: Role;
}