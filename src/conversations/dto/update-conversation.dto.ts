import { IsOptional, IsString, Length } from 'class-validator';

export class UpdateConversationDto {
  @IsOptional()
  @IsString()
  @Length(1, 100)
  name?: string;

  @IsOptional()
  @IsString()
  avatar?: string;

  @IsOptional()
  @IsString()
  @Length(0, 500)
  description?: string;
}
