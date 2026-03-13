import { IsOptional, IsString, IsInt, IsDateString } from 'class-validator';
import { Transform, Type } from 'class-transformer';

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
}