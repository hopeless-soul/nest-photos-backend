import { Injectable } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { Photo } from "./entities/photo.entity";
import { Repository } from 'typeorm';

@Injectable()
export class PhotoStatsService {
    constructor(
        @InjectRepository(Photo)
        private photosRepository: Repository<Photo>,
    ) { }

    async getDailyStats(): Promise<{ date: string; count: number }[]> {
        const days = 10;
        const includeDeleted = false;

        let query = this.photosRepository
            .createQueryBuilder('photo')
            .select("TO_CHAR(photo.createdAt, 'Mon DD')", 'date')
            .addSelect('COUNT(*)', 'count')
            .where('photo.createdAt >= NOW() - INTERVAL :days', { days: `${days} days` });

        if (!includeDeleted) {
            query = query.andWhere('photo.deletedAt IS NULL');
        }

        const rows = await query
            .groupBy("TO_CHAR(photo.createdAt, 'Mon DD'), DATE(photo.createdAt)")
            .orderBy('DATE(photo.createdAt)', 'ASC')
            .getRawMany();

        return rows.map(r => ({ date: r.date, count: Number(r.count) }));
    }
}