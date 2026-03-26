import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Photo } from 'src/photos/entities/photo.entity';
import { LikesModule } from 'src/likes/likes.module';
import { Bookmark } from './entities/bookmark.entity';
import { BookmarksController } from './bookmarks.controller';
import { BookmarksService } from './bookmarks.service';

// Circular dependency avoidance:
// PhotosModule imports BookmarksModule (for isSaved enrichment).
// If BookmarksModule also imported PhotosModule, we'd have a circular dependency —
// the #1 cause of NestJS runtime crashes (arch-avoid-circular-deps).
//
// Solution: register the Photo *entity* directly via TypeOrmModule.forFeature([Photo])
// instead of importing PhotosModule. This gives BookmarksService access to the
// photos table (for existence checks and bookmark list queries) without creating
// a circular module dependency.
@Module({
    imports: [TypeOrmModule.forFeature([Bookmark, Photo]), LikesModule],
    controllers: [BookmarksController],
    providers: [BookmarksService],
    exports: [BookmarksService],
})
export class BookmarksModule {}
