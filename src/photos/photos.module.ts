import { Module } from '@nestjs/common';
import { PhotosService } from './photos.service';
import { PhotosController } from './photos.controller';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Photo } from './entities/photo.entity';
import { LikesModule } from '../likes/likes.module';
import { BookmarksModule } from '../bookmarks/bookmarks.module'
import { PhotoStatsService } from './photo-stats.service';

@Module({
  imports: [TypeOrmModule.forFeature([Photo]), LikesModule, BookmarksModule],
  controllers: [PhotosController],
  providers: [PhotosService, PhotoStatsService],
})
export class PhotosModule {}
