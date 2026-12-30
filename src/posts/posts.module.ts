import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AuthModule } from '../auth/auth.module';
import { BlocksModule } from '../blocks/blocks.module';
import { FollowsModule } from '../follows/follows.module';
import { NotificationsModule } from '../notifications/notifications.module';
import { Sector } from '../stocks/entities/sector.entity';
import { Stock } from '../stocks/entities/stock.entity';
import { User } from '../users/entities/user.entity';
import { CommentsController } from './comments.controller';
import { CommentsService } from './comments.service';
import { Comment } from './entities/comment.entity';
import { CommentMention } from './entities/comment-mention.entity';
import { PollOption } from './entities/poll-option.entity';
import { PollVote } from './entities/poll-vote.entity';
import { PostReaction } from './entities/post-reaction.entity';
import { PostMention } from './entities/post-mention.entity';
import { Post } from './entities/post.entity';
import { PostReport } from './entities/post-report.entity';
import { MentionsService } from './mentions.service';
import { PollsService } from './polls.service';
import { PostReportsController } from './post-reports.controller';
import { PostReportsService } from './post-reports.service';
import { PostsController } from './posts.controller';
import { PostsService } from './posts.service';
import { UserPostsController } from './user-posts.controller';
import { ReactionsController } from './reactions.controller';
import { ReactionsService } from './reactions.service';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      Post,
      PostMention,
      PollOption,
      PollVote,
      PostReaction,
      PostReport,
      Comment,
      CommentMention,
      User,
      Sector,
      Stock,
    ]),
    FollowsModule,
    NotificationsModule,
    BlocksModule,
    AuthModule,
  ],
  controllers: [
    PostsController,
    UserPostsController,
    ReactionsController,
    CommentsController,
    PostReportsController,
  ],
  providers: [
    PostsService,
    ReactionsService,
    CommentsService,
    MentionsService,
    PollsService,
    PostReportsService,
  ],
})
export class PostsModule {}
