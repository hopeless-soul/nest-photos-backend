
import { Column, CreateDateColumn, Entity, ManyToOne, PrimaryGeneratedColumn, Unique } from 'typeorm';
import { User } from '../../users/entities/user.entity';
import { Photo } from '../../photos/entities/photo.entity';

@Entity()
@Unique(['userId', 'photoId'])
export class Bookmark {
    @PrimaryGeneratedColumn()
    id: number;

    @ManyToOne(() => User, { onDelete: 'CASCADE' })
    user: User;

    @Column({ type: 'uuid' })
    userId: string;

    @ManyToOne(() => Photo, { onDelete: 'CASCADE' })
    photo: Photo;

    @Column({ type: 'uuid' })
    photoId: string;

    @CreateDateColumn()
    createdAt: Date;
}
