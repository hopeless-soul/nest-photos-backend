import { Injectable, NotFoundException } from '@nestjs/common';
import { CreatePhotoDto } from './dto/create-photo.dto';
import { UpdatePhotoDto } from './dto/update-photo.dto';
import { InjectRepository } from '@nestjs/typeorm';
import { Photo } from './entities/photo.entity';
import { plainToInstance } from 'class-transformer';
import { PhotoResponseDto } from './dto/photo-response.dto';
import { QueryPhotoDto } from './dto/query-photo.dto';
import { Between, ILike, MoreThanOrEqual, LessThanOrEqual, Not, IsNull, Repository } from 'typeorm';
import { format } from 'date-fns';
import { LikesService } from '../likes/likes.service';
import { BookmarksService } from '../bookmarks/bookmarks.service';
import { Role } from '../users/enums/role.enum';


@Injectable()
export class PhotosService {
  constructor(
    @InjectRepository(Photo)
    private photosRepository: Repository<Photo>,
    private likesService: LikesService,
    private bookmarksService: BookmarksService,
  ) { }

  private async enrichPhotos(photos: Photo[], userId?: number): Promise<any[]> {
    // NOTE: N+1 query risk — for each photo we fire 2-3 separate DB queries.
    // For small lists this is fine. At scale, replace with a single
    // batch query per service (e.g. SELECT photoId, COUNT(*) FROM like
    // WHERE photoId IN (...) GROUP BY photoId).
    //
    // We spread the entity into a plain object first (...photo) so that
    // plainToInstance() receives a regular JS object. If we passed the
    // TypeORM entity class instance directly, class-transformer would apply
    // @Exclude/@Expose rules from *both* the entity decorators and the DTO,
    // producing unexpected results.
    return Promise.all(
      photos.map(async (photo) => ({
        ...photo,
        likeCount: await this.likesService.getLikeCount(photo.id),
        hasLiked: userId ? await this.likesService.hasUserLiked(photo.id, userId) : false,
        isSaved: userId ? await this.bookmarksService.hasUserSaved(photo.id, userId) : false,
      })),
    );
  }

  private async findPhotoOrThrow(id: number): Promise<Photo> {
    const photo = await this.photosRepository.findOne({
      where: { id },
      relations: { comments: { author: true }, author: true },
    });
    if (!photo) throw new NotFoundException(`Photo #${id} not found`);
    return photo;
  }

  create(createPhotoDto: CreatePhotoDto, author: any) {
    const photo = this.photosRepository.create({
      ...createPhotoDto,
      author: { id: author.userId }
    }); // Automatically generates an ID
    return this.photosRepository.save(photo);
  }

  async findAll(user: any, query: QueryPhotoDto = {}) {
    const isAdmin = user.roles.includes(Role.ADMIN);
    const where: any = isAdmin ? {} : { author: { id: user.userId } };

    if (query.id) where.id = query.id;
    if (query.published !== undefined) where.isPublished = query.published;
    if (query.authorId) where.author = { id: query.authorId };
    if (query.authorEmail) where.author = { ...where.author, email: ILike(`%${query.authorEmail}%`) };
    if (query.authorUsername) where.author = { ...where.author, username: ILike(`%${query.authorUsername}%`) };
    if (query.from && query.to) where.createdAt = Between(new Date(query.from), new Date(query.to));
    else if (query.from) where.createdAt = MoreThanOrEqual(new Date(query.from));
    else if (query.to) where.createdAt = LessThanOrEqual(new Date(query.to));

    const photos = await this.photosRepository.find({
      where,
      relations: { comments: { author: true }, author: true },
      order: { createdAt: 'DESC' },
    });
    const enriched = await this.enrichPhotos(photos, user.userId);
    return plainToInstance(PhotoResponseDto, enriched, { excludeExtraneousValues: true });
  }


  async findOne(id: number, user: any): Promise<PhotoResponseDto> {
    const photo = await this.findPhotoOrThrow(id);
    const isAdmin = user.roles.includes(Role.ADMIN);
    if (!isAdmin && photo.author.id !== user.userId) {
      throw new NotFoundException(`Photo #${id} not found for current user`);
    }
    const [enriched] = await this.enrichPhotos([photo], user.userId);
    return plainToInstance(PhotoResponseDto, enriched, { excludeExtraneousValues: true });
  }

  async getPublicUserPhotos(username: string) {
    const photos = await this.photosRepository.find({
      where: { isPublished: true, author: { username } },
      relations: { comments: { author: true }, author: true },
      order: { createdAt: 'DESC' },
    });
    const enriched = await this.enrichPhotos(photos);
    return plainToInstance(PhotoResponseDto, enriched, { excludeExtraneousValues: true });
  }


  async update(id: number, updatePhotoDto: UpdatePhotoDto, user: any) {
    const photo = await this.findPhotoOrThrow(id);
    const isAdmin = user.roles.includes(Role.ADMIN);
    if (!isAdmin && photo.author.id !== user.userId) {
      throw new NotFoundException(`Photo #${id} not found for current user`);
    }
    Object.assign(photo, updatePhotoDto);
    return await this.photosRepository.save(photo);
  }

  // soft delete 
  async remove(id: number): Promise<void> {
    const photo = await this.findPhotoOrThrow(id);
    await this.photosRepository.softRemove(photo);
  }

  // restore soft-deleted photo
  async restore(id: number): Promise<Photo> {
    await this.photosRepository.restore(id);
    return await this.findPhotoOrThrow(id);
  }

  // hard delete — only if you explicitly need it
  async hardRemove(id: number): Promise<void> {
    const photo = await this.findPhotoOrThrow(id);
    await this.photosRepository.remove(photo);
  }

  findAllWithDeleted() {
    return this.photosRepository.find({
      withDeleted: true,
      where: { deletedAt: Not(IsNull()) }
    });
  }

  async getFeed(userId: number): Promise<PhotoResponseDto[]> {
    const photos = await this.photosRepository.find({
      where: { isPublished: true },
      relations: { comments: { author: true }, author: true },
      order: { createdAt: 'DESC' },
    });
    const enriched = await this.enrichPhotos(photos, userId);
    return plainToInstance(PhotoResponseDto, enriched, { excludeExtraneousValues: true });
  }

  async getPublicFeed(): Promise<PhotoResponseDto[]> {
    const photos = await this.photosRepository.find({
      where: { isPublished: true },
      relations: { comments: { author: true }, author: true },
      order: { createdAt: 'DESC' },
      take: 2,
    });
    const enriched = await this.enrichPhotos(photos);
    return plainToInstance(PhotoResponseDto, enriched, { excludeExtraneousValues: true });
  }

  async getDailyStats(): Promise<{ date: string; count: number }[]> {
    const days = 10;
    const result: { date: string; count: number }[] = [];

    for (let i = days - 1; i >= 0; i--) {
      const date = new Date();
      date.setDate(date.getDate() - i);
      date.setHours(0, 0, 0, 0);

      const next = new Date(date);
      next.setDate(next.getDate() + 1);

      const count = await this.photosRepository.count({
        where: { createdAt: Between(date, next) },
      });

      result.push({ date: format(date, 'MMM d'), count });
    }

    return result;
  }


}
