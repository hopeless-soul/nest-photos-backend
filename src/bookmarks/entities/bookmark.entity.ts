import { Photo } from 'src/photos/entities/photo.entity';
import { User } from 'src/users/entities/user.entity';
import { Column, CreateDateColumn, Entity, ManyToOne, PrimaryGeneratedColumn, Unique } from 'typeorm';

@Entity()
@Unique(['userId', 'photoId'])
export class Bookmark {
    @PrimaryGeneratedColumn()
    id: number;

    @ManyToOne(() => User, { onDelete: 'CASCADE' })
    user: User;

    @Column()
    userId: number;

    @ManyToOne(() => Photo, { onDelete: 'CASCADE' })
    photo: Photo;

    @Column()
    photoId: number;

    @CreateDateColumn()
    createdAt: Date;
}
