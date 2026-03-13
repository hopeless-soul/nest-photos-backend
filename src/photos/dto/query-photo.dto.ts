import { IsBoolean, IsDateString, IsInt, IsOptional, IsString } from 'class-validator';
import { Transform, Type } from 'class-transformer';

export class QueryPhotoDto {
    @IsOptional() 
    @IsBoolean() 
    @Transform(({ value }) => value === 'true')
    published?: boolean;

    @IsOptional() 
    @IsInt() 
    @Type(() => Number)
    authorId?: number;

    @IsOptional() 
    @IsInt() 
    @Type(() => Number)
    id?: number;

    @IsOptional() 
    @IsString()
    authorEmail?: string;

    @IsOptional() 
    @IsString()
    authorUsername?: string;

    @IsOptional() 
    @IsDateString()
    from?: string;

    @IsOptional() 
    @IsDateString()
    to?: string;
}