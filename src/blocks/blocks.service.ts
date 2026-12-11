import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { UserFollow } from '../follows/entities/user-follow.entity';
import { Notification } from '../notifications/entities/notification.entity';
import { DeletionStatus, User } from '../users/entities/user.entity';
import {
  BlockedUserPreview,
  toBlockedPreview,
} from '../users/public-profile';
import { UserBlock } from './entities/user-block.entity';

@Injectable()
export class BlocksService {
  constructor(
    @InjectRepository(UserBlock)
    private readonly blocks: Repository<UserBlock>,
    @InjectRepository(User)
    private readonly users: Repository<User>,
    @InjectRepository(UserFollow)
    private readonly userFollows: Repository<UserFollow>,
    @InjectRepository(Notification)
    private readonly notifications: Repository<Notification>,
  ) {}

  async block(blockerId: string, blockedId: string): Promise<UserBlock> {
    if (blockerId === blockedId) {
      throw new BadRequestException('You cannot block yourself');
    }
    await this.ensureActiveUser(blockerId);
    await this.ensureActiveUser(blockedId);

    const existing = await this.blocks.findOne({
      where: { blockerId, blockedId },
    });
    if (existing) {
      return existing;
    }

    const saved = await this.blocks.save(
      this.blocks.create({ blockerId, blockedId }),
    );
    await this.unfollowBothWays(blockerId, blockedId);
    await this.dropNotificationsBetween(blockerId, blockedId);
    return saved;
  }

  async unblock(blockerId: string, blockedId: string): Promise<void> {
    await this.ensureActiveUser(blockerId);
    await this.blocks.delete({ blockerId, blockedId });
  }

  async listBlockedUsers(blockerId: string): Promise<BlockedUserPreview[]> {
    await this.ensureActiveUser(blockerId);
    const rows = await this.blocks.find({
      where: { blockerId },
      relations: { blocked: true },
      order: { createdAt: 'DESC' },
    });
    return rows
      .filter((row) => row.blocked?.deletionStatus !== DeletionStatus.DELETED)
      .map((row) => toBlockedPreview(row.blocked));
  }

  async areBlocked(userA: string, userB: string): Promise<boolean> {
    if (!userA || !userB || userA === userB) {
      return false;
    }
    return this.blocks.exists({
      where: [
        { blockerId: userA, blockedId: userB },
        { blockerId: userB, blockedId: userA },
      ],
    });
  }

  async hiddenAuthorIds(viewerId: string): Promise<string[]> {
    const rows = await this.blocks.find({
      where: [{ blockerId: viewerId }, { blockedId: viewerId }],
      select: { blockerId: true, blockedId: true },
    });
    const ids = new Set<string>();
    for (const row of rows) {
      if (row.blockerId !== viewerId) {
        ids.add(row.blockerId);
      }
      if (row.blockedId !== viewerId) {
        ids.add(row.blockedId);
      }
    }
    return [...ids];
  }

  async assertCanSeeAuthor(
    viewerId: string,
    authorId: string,
    notFoundMessage: string,
  ): Promise<void> {
    if (await this.areBlocked(viewerId, authorId)) {
      throw new NotFoundException(notFoundMessage);
    }
  }

  async assertCanMention(
    authorId: string,
    mentionedUserIds: string[],
  ): Promise<void> {
    if (!mentionedUserIds.length) {
      return;
    }
    const rows = await this.blocks.find({
      where: [
        { blockerId: authorId, blockedId: In(mentionedUserIds) },
        { blockerId: In(mentionedUserIds), blockedId: authorId },
      ],
    });
    if (rows.length) {
      throw new BadRequestException(
        'You cannot mention a user you have a block relationship with',
      );
    }
  }

  private async dropNotificationsBetween(a: string, b: string): Promise<void> {
    await this.notifications
      .createQueryBuilder()
      .delete()
      .where(
        '(recipient_id = :a AND actor_id = :b) OR (recipient_id = :b AND actor_id = :a)',
        { a, b },
      )
      .execute();
  }

  private async unfollowBothWays(a: string, b: string): Promise<void> {
    await this.removeFollow(a, b);
    await this.removeFollow(b, a);
  }

  private async removeFollow(
    followerId: string,
    followeeId: string,
  ): Promise<void> {
    const result = await this.userFollows.delete({ followerId, followeeId });
    if (result.affected) {
      await this.userFollows.query(
        `UPDATE "users" SET follower_count = GREATEST(follower_count + $1, 0) WHERE id = $2`,
        [-1, followeeId],
      );
    }
  }

  private async ensureActiveUser(id: string): Promise<void> {
    const user = await this.users.findOne({ where: { id } });
    if (!user || user.deletionStatus === DeletionStatus.DELETED) {
      throw new NotFoundException(`User ${id} not found`);
    }
  }
}
