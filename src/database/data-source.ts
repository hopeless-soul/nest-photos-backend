import { DataSource } from 'typeorm';
import * as dotenv from 'dotenv';
import { User } from '../users/entities/user.entity';
import { Photo } from '../photos/entities/photo.entity';
import { Comment } from '../comments/entities/comment.entity';
import { Like } from '../likes/entities/like.entity';
import { Bookmark } from '../bookmarks/entities/bookmark.entity';
import { Conversation } from '../conversations/entities/conversation.entity';
import { ConversationParties } from '../conversations/entities/conversation-parties.entity';
import { Message } from '../messages/entities/message.entity';

dotenv.config({ path: process.env.ENV_FILE ?? '.env', override: true });

export default new DataSource({
    type: 'postgres',
    host: process.env.DB_HOST ?? 'localhost',
    port: parseInt(process.env.DB_PORT ?? '5432'),
    username: process.env.DB_USERNAME ?? 'postgres',
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    entities: [User, Photo, Comment, Like, Bookmark, Conversation, ConversationParties, Message],
    migrations: ['src/migrations/*.ts'],
    synchronize: false,
    ssl: process.env.NODE_ENV === 'production' ? { rejectUnauthorized: false } : false,
});
