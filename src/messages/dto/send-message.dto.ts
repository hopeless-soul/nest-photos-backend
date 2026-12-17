import { IsOptional, IsString, IsUrl, IsUUID, Length, ValidateIf } from 'class-validator';
import { ApiHideProperty } from '@nestjs/swagger';

export class SendMessageDto {
  @IsOptional()
  @IsString()
  @Length(1, 4000)
  content?: string;

  @IsOptional()
  @IsUUID()
  replyToMessageId?: string;

  @IsOptional()
  @IsString()
  photoId?: string;

  @IsOptional()
  @IsUrl()
  photoUrl?: string;

  @IsOptional()
  @IsString()
  @Length(0, 255)
  photoTitle?: string;

  @ApiHideProperty()
  @ValidateIf((o: SendMessageDto) => !o.content && !o.photoId)
  mustHaveContentOrPhoto?: never;
}
