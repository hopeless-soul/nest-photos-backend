
import { Column, CreateDateColumn, Entity, ManyToOne, PrimaryGeneratedColumn, Unique } from 'typeorm';
import { User } from '../../users/entities/user.entity';
import { Photo } from '../../photos/entities/photo.entity';

// @Unique at the class level creates a composite unique constraint across
// both columns in the database — one like per user per photo, enforced at DB level.
@Entity()
@Unique(['userId', 'photoId'])
export class Like {
    @PrimaryGeneratedColumn()
    id: number;

    // onDelete: 'CASCADE' — if the parent User or Photo row is deleted,
    // all associated Like rows are automatically removed by the database.
    // Without this, deleting a user/photo would cause a foreign key violation.
    @ManyToOne(() => User, { onDelete: 'CASCADE' })
    user: User;

    // Denormalized FK column — storing userId as a plain column alongside
    // the relation lets us query likes by userId without loading the User entity.
    @Column({ type: 'uuid' })
    userId: string;

    @ManyToOne(() => Photo, { onDelete: 'CASCADE' })
    photo: Photo;

    @Column({ type: 'uuid' })
    photoId: string;

    @CreateDateColumn()
    createdAt: Date;
}
