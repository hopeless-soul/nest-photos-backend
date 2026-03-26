import { Module } from '@nestjs/common';
import { PhotosService } from './photos.service';
import { PhotosController } from './photos.controller';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Photo } from './entities/photo.entity';
import { LikesModule } from 'src/likes/likes.module';
import { BookmarksModule } from 'src/bookmarks/bookmarks.module';

@Module({
  imports: [TypeOrmModule.forFeature([Photo]), LikesModule, BookmarksModule],
  controllers: [PhotosController],
  providers: [PhotosService],
})
export class PhotosModule {}
