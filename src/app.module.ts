import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { TypeOrmModule } from '@nestjs/typeorm';
import { AdsModule } from './ads/ads.module';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AuthModule } from './auth/auth.module';
import { BlocksModule } from './blocks/blocks.module';
import { UserBlock } from './blocks/entities/user-block.entity';
import { FirebaseAuthGuard } from './auth/guards/firebase-auth.guard';
import { SectorFollow } from './follows/entities/sector-follow.entity';
import { StockFollow } from './follows/entities/stock-follow.entity';
import { UserFollow } from './follows/entities/user-follow.entity';
import { FollowsModule } from './follows/follows.module';
import { DeviceToken } from './notifications/entities/device-token.entity';
import { Notification } from './notifications/entities/notification.entity';
import { Comment } from './posts/entities/comment.entity';
import { CommentMention } from './posts/entities/comment-mention.entity';
import { PollOption } from './posts/entities/poll-option.entity';
import { PollVote } from './posts/entities/poll-vote.entity';
import { PostReaction } from './posts/entities/post-reaction.entity';
import { PostMention } from './posts/entities/post-mention.entity';
import { PostReport } from './posts/entities/post-report.entity';
import { Post } from './posts/entities/post.entity';
import { NotificationsModule } from './notifications/notifications.module';
import { PostsModule } from './posts/posts.module';
import { Sector } from './stocks/entities/sector.entity';
import { Stock } from './stocks/entities/stock.entity';
import { StocksModule } from './stocks/stocks.module';
import { StorageModule } from './storage/storage.module';
import { User } from './users/entities/user.entity';
import { UsersModule } from './users/users.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    TypeOrmModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => {
        // Cloud SQL via Unix socket when INSTANCE_CONNECTION_NAME is set
        // (Cloud Run mounts /cloudsql/<project:region:instance>).
        const instanceConnectionName = config.get<string>(
          'INSTANCE_CONNECTION_NAME',
        );

        return {
          type: 'postgres' as const,
          ...(instanceConnectionName
            ? { host: `/cloudsql/${instanceConnectionName}` }
            : {
                host: config.get<string>('DB_HOST', 'localhost'),
                port: parseInt(config.get<string>('DB_PORT', '5432'), 10),
              }),
          username: config.get<string>('DB_USERNAME'),
          password: config.get<string>('DB_PASSWORD'),
          database: config.get<string>('DB_NAME'),
          entities: [
            User,
            Stock,
            Sector,
            UserFollow,
            StockFollow,
            SectorFollow,
            UserBlock,
            Post,
            PostReport,
            PostMention,
            PollOption,
            PollVote,
            PostReaction,
            Comment,
            CommentMention,
            Notification,
            DeviceToken,
          ],
          synchronize: config.get<string>('DB_SYNCHRONIZE') === 'true',
        };
      },
    }),
    AuthModule,
    StorageModule,
    UsersModule,
    StocksModule,
    FollowsModule,
    BlocksModule,
    PostsModule,
    NotificationsModule,
    AdsModule,
  ],
  controllers: [AppController],
  providers: [
    AppService,
    {
      provide: APP_GUARD,
      useClass: FirebaseAuthGuard,
    },
  ],
})
export class AppModule {}
