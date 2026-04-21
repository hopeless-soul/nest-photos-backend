// scripts/seed.ts
import { DataSource } from 'typeorm';
import { User } from '../src/users/entities/user.entity';
import { Photo } from '../src/photos/entities/photo.entity';
import { Role } from '../src/users/enums/role.enum';
import * as bcrypt from 'bcrypt';
import * as dotenv from 'dotenv';
import { Like } from 'src/likes/entities/like.entity';
import { Bookmark } from 'src/bookmarks/entities/bookmark.entity';
import { Comment } from 'src/comments/entities/comment.entity';

dotenv.config();

const dataSource = new DataSource({
    type: 'postgres',
    host: process.env.DB_HOST ?? 'localhost',
    port: parseInt(process.env.DB_PORT ?? '5432'),
    username: process.env.DB_USERNAME ?? 'postgres',
    password: process.env.DB_PASSWORD ?? 'secret',
    database: process.env.DB_NAME ?? 'myapp',
    entities: [Photo, User, Comment, Like, Bookmark],
    synchronize: false,
});

async function seed() {
    await dataSource.initialize();
    console.log('✅ Connected to database');

    const userRepo = dataSource.getRepository(User);
    const photoRepo = dataSource.getRepository(Photo);

    // ── Clear ──
    console.log('🧹 Clearing existing data...');
    await dataSource.query('TRUNCATE TABLE "photo" CASCADE');
    await dataSource.query('TRUNCATE TABLE "user" CASCADE');
    console.log('   ✓ Tables cleared');

    // ── Seed users ──
    console.log('👤 Seeding users...');

    const adminUser = userRepo.create({
        username: 'admin',
        email: 'admin@test.com',
        password: await bcrypt.hash('12345678', 10),
        roles: [Role.ADMIN, Role.USER],
        isActive: true,
    });

    const alice = userRepo.create({
        username: 'alice',
        email: 'alice@photos.dev',
        password: await bcrypt.hash('alice1234', 10),
        roles: [Role.USER],
        isActive: true,
    });

    const bob = userRepo.create({
        username: 'bob',
        email: 'bob@photos.dev',
        password: await bcrypt.hash('bob12345', 10),
        roles: [Role.USER],
        isActive: true,
    });

    const charlie = userRepo.create({
        username: 'charlie',
        email: 'charlie@photos.dev',
        password: await bcrypt.hash('charlie1234', 10),
        roles: [Role.USER],
        isActive: false,
    });

    const savedAdmin = await userRepo.save(adminUser);
    const savedAlice = await userRepo.save(alice);
    const savedBob = await userRepo.save(bob);
    const savedCharlie = await userRepo.save(charlie);

    console.log(`   ✓ admin   (id: ${savedAdmin.id})`);
    console.log(`   ✓ alice   (id: ${savedAlice.id})`);
    console.log(`   ✓ bob     (id: ${savedBob.id})`);
    console.log(`   ✓ charlie (id: ${savedCharlie.id})`);

    // ── Seed photos ──
    console.log('📸 Seeding photos...');

    const photoData = [
        // admin
        {
            title: 'Mountain Sunset',
            description: 'Golden hour over the peaks, the sky was on fire.',
            url: 'https://images.unsplash.com/photo-1506905925346-21bda4d32df4?w=800',
            isPublished: true,
            author: savedAdmin,
        },
        {
            title: 'City Lights',
            description: 'Downtown at midnight, neon reflections on wet pavement.',
            url: 'https://images.unsplash.com/photo-1477959858617-67f85cf4f1df?w=800',
            isPublished: true,
            author: savedAdmin,
        },
        // alice
        {
            title: 'Forest Path',
            description: 'A quiet morning walk through the mist.',
            url: 'https://images.unsplash.com/photo-1448375240586-882707db888b?w=800',
            isPublished: true,
            author: savedAlice,
        },
        {
            title: 'Ocean Waves',
            description: 'The tide coming in at dusk, peaceful and vast.',
            url: 'https://images.unsplash.com/photo-1505118380757-91f5f5632de0?w=800',
            isPublished: true,
            author: savedAlice,
        },
        {
            title: 'Draft: Rainy Window',
            description: 'An unfinished thought on a grey afternoon.',
            url: 'https://images.unsplash.com/photo-1519692933481-e162a57d6721?w=800',
            isPublished: false,
            author: savedAlice,
        },
        // bob
        {
            title: 'Desert Dunes',
            description: 'Wind sculpted sand as far as the eye can see.',
            url: 'https://images.unsplash.com/photo-1509316785289-025f5b846b35?w=800',
            isPublished: true,
            author: savedBob,
        },
        {
            title: 'Snowy Cabin',
            description: 'A cosy cabin buried in fresh winter snow.',
            url: 'https://images.unsplash.com/photo-1518780664697-55e3ad937233?w=800',
            isPublished: true,
            author: savedBob,
        },
        {
            title: 'Draft: Abstract Blur',
            description: 'Still deciding if this one is worth posting.',
            url: 'https://images.unsplash.com/photo-1541701494587-cb58502866ab?w=800',
            isPublished: false,
            author: savedBob,
        },
        // charlie (inactive user, still has photos)
        {
            title: 'Rooftop View',
            description: 'The city from above on a clear summer evening.',
            url: 'https://images.unsplash.com/photo-1477959858617-67f85cf4f1df?w=800',
            isPublished: true,
            author: savedCharlie,
        },
    ];

    for (const p of photoData) {
        const photo = photoRepo.create(p);
        const saved = await photoRepo.save(photo);
        console.log(`   ✓ "${saved.title}" → ${p.author.username} (published: ${p.isPublished})`);
    }

    console.log('\n🎉 Seed complete!');
    console.log('\nTest credentials:');
    console.log('  admin@test.com    / 12345678   (admin + user)');
    console.log('  alice@photos.dev    / alice1234   (user)');
    console.log('  bob@photos.dev      / bob12345    (user)');
    console.log('  charlie@photos.dev  / charlie1234 (user, inactive)');

    await dataSource.destroy();
}

seed().catch(e => {
    console.error('❌ Seed failed:', e);
    process.exit(1);
});