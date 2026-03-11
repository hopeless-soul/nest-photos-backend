import { Column, CreateDateColumn, DeleteDateColumn, Entity, PrimaryGeneratedColumn, UpdateDateColumn } from "typeorm";

@Entity()
export class Photo {
    @PrimaryGeneratedColumn()
    id: number;

    @Column({ length: 500 })
    name: string;

    @Column('text')
    description: string;

    @Column('text')
    url: string;

    @Column('boolean')
    isPublished: boolean;

    @CreateDateColumn()
    createdAt: Date;                // auto-set on INSERT

    @UpdateDateColumn()
    updatedAt: Date;                // auto-set on UPDATE

    @DeleteDateColumn()
    deletedAt: Date | null;         // enables soft delete
}
