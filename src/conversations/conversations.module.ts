import { Module } from '@nestjs/common';
import { ConversationsController } from './conversations.controller';
import { ConversationsService } from './conversations.service';
import { TypeOrmModule } from '@nestjs/typeorm';
import { Conversation } from './entities/conversation.entity';
import { ConversationParties } from './entities/conversation-parties.entity';
import { User } from 'src/users/entities/user.entity';
import { ChatModule } from 'src/gateway/chat.module';

@Module({
  imports: [
    TypeOrmModule.forFeature([Conversation, ConversationParties, User]),
    ChatModule,
  ],
  controllers: [ConversationsController],
  providers: [ConversationsService],
  exports: [ConversationsService],
})
export class ConversationsModule { }
