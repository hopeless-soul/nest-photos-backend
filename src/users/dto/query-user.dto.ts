import { IsOptional, IsString, IsInt, IsDateString, IsEnum } from 'class-validator';
import { Transform, Type } from 'class-transformer';
import { Role } from '../enums/role.enum';

export class QueryUserDto {
    @IsOptional() @IsInt() @Type(() => Number)
    id?: number;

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