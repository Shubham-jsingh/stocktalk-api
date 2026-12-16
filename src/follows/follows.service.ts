import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository, SelectQueryBuilder } from 'typeorm';
import { BlocksService } from '../blocks/blocks.service';
import { FeedPage } from '../common/types/feed-page';
import { NotificationsService } from '../notifications/notifications.service';
import {
  decodeFeedCursor,
  encodeFeedCursor,
} from '../posts/feed-cursor';
import { Sector } from '../stocks/entities/sector.entity';
import { Stock } from '../stocks/entities/stock.entity';
import { DeletionStatus, User } from '../users/entities/user.entity';
import { FollowListQueryDto } from './dto/follow-list-query.dto';
import { SectorFollow } from './entities/sector-follow.entity';
import { StockFollow } from './entities/stock-follow.entity';
import { NotificationLevel, UserFollow } from './entities/user-follow.entity';

type PublicUser = Omit<User, 'password'>;
type FollowedUser = PublicUser & { notificationLevel: NotificationLevel };

@Injectable()
export class FollowsService {
  constructor(
    @InjectRepository(UserFollow)
    private readonly userFollows: Repository<UserFollow>,
    @InjectRepository(StockFollow)
    private readonly stockFollows: Repository<StockFollow>,
    @InjectRepository(SectorFollow)
    private readonly sectorFollows: Repository<SectorFollow>,
    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,
    @InjectRepository(Stock)
    private readonly stocksRepository: Repository<Stock>,
    @InjectRepository(Sector)
    private readonly sectorsRepository: Repository<Sector>,
    private readonly notificationsService: NotificationsService,
    private readonly blocksService: BlocksService,
  ) {}

  async followStock(userId: string, stockId: string): Promise<StockFollow> {
    await this.ensureUser(userId);
    const stock = await this.stocksRepository.existsBy({ id: stockId });
    if (!stock) {
      throw new NotFoundException(`Stock ${stockId} not found`);
    }
    return this.insertFollow(
      this.stockFollows,
      { userId, stockId },
      'stocks',
      stockId,
    );
  }

  async unfollowStock(userId: string, stockId: string): Promise<void> {
    await this.deleteFollow(
      this.stockFollows,
      { userId, stockId },
      'stocks',
      stockId,
      userId,
    );
  }

  async followSector(userId: string, sectorId: string): Promise<SectorFollow> {
    await this.ensureUser(userId);
    const sector = await this.sectorsRepository.existsBy({ id: sectorId });
    if (!sector) {
      throw new NotFoundException(`Sector ${sectorId} not found`);
    }
    return this.insertFollow(
      this.sectorFollows,
      { userId, sectorId },
      'sectors',
      sectorId,
    );
  }

  async unfollowSector(userId: string, sectorId: string): Promise<void> {
    await this.deleteFollow(
      this.sectorFollows,
      { userId, sectorId },
      'sectors',
      sectorId,
      userId,
    );
  }

  async followUser(userId: string, targetUserId: string): Promise<UserFollow> {
    if (userId === targetUserId) {
      throw new BadRequestException('You cannot follow yourself');
    }
    await this.ensureUser(userId);
    const target = await this.usersRepository.existsBy({ id: targetUserId });
    if (!target) {
      throw new NotFoundException(`User ${targetUserId} not found`);
    }
    if (await this.blocksService.areBlocked(userId, targetUserId)) {
      throw new ForbiddenException('You cannot follow this user');
    }
    return this.insertFollow(
      this.userFollows,
      { followerId: userId, followeeId: targetUserId },
      'users',
      targetUserId,
      () => this.notificationsService.onUserFollowed(userId, targetUserId),
    );
  }

  async unfollowUser(userId: string, targetUserId: string): Promise<void> {
    await this.deleteFollow(
      this.userFollows,
      { followerId: userId, followeeId: targetUserId },
      'users',
      targetUserId,
      userId,
    );
  }

  async setNotificationLevel(
    userId: string,
    targetUserId: string,
    level: NotificationLevel,
  ): Promise<{ level: NotificationLevel }> {
    const result = await this.userFollows.update(
      { followerId: userId, followeeId: targetUserId },
      { notificationLevel: level },
    );
    if (!result.affected) {
      throw new NotFoundException('You do not follow this user');
    }
    return { level };
  }

  async getFollowedUserIds(userId: string): Promise<string[]> {
    const rows = await this.userFollows.find({
      where: { followerId: userId },
      select: { followerId: true, followeeId: true },
    });
    return rows.map((row) => row.followeeId);
  }

  async getFollowedSectorIds(userId: string): Promise<string[]> {
    const rows = await this.sectorFollows.find({
      where: { userId },
      select: { userId: true, sectorId: true },
    });
    return rows.map((row) => row.sectorId);
  }

  async getFollowedStockIds(userId: string): Promise<string[]> {
    const rows = await this.stockFollows.find({
      where: { userId },
      select: { userId: true, stockId: true },
    });
    return rows.map((row) => row.stockId);
  }

  async listFollows(userId: string): Promise<{
    stocks: Stock[];
    sectors: Sector[];
    users: FollowedUser[];
  }> {
    await this.ensureUser(userId);
    const [stockIds, sectorIds, userFollows] = await Promise.all([
      this.getFollowedStockIds(userId),
      this.getFollowedSectorIds(userId),
      this.userFollows.find({ where: { followerId: userId } }),
    ]);
    const levels = new Map(
      userFollows.map((row) => [row.followeeId, row.notificationLevel]),
    );

    const [{ stocks, sectors }, users] = await Promise.all([
      this.loadWatchlist(stockIds, sectorIds),
      levels.size
        ? this.usersRepository.find({ where: { id: In([...levels.keys()]) } })
        : Promise.resolve([]),
    ]);

    return {
      stocks,
      sectors,
      users: users.map((user) => ({
        ...this.stripPassword(user),
        notificationLevel: levels.get(user.id) ?? NotificationLevel.ALL,
      })),
    };
  }

  /**
   * Another user's watchlist: the stocks and sectors they follow. Deleted users 404, and
   * when either side has blocked the other the list is empty, like the follower lists.
   */
  async listWatchlist(
    userId: string,
    viewerId: string,
  ): Promise<{ stocks: Stock[]; sectors: Sector[] }> {
    await this.ensureListedUser(userId);
    if (
      userId !== viewerId &&
      (await this.blocksService.areBlocked(viewerId, userId))
    ) {
      return { stocks: [], sectors: [] };
    }
    const [stockIds, sectorIds] = await Promise.all([
      this.getFollowedStockIds(userId),
      this.getFollowedSectorIds(userId),
    ]);
    return this.loadWatchlist(stockIds, sectorIds);
  }

  private async loadWatchlist(
    stockIds: string[],
    sectorIds: string[],
  ): Promise<{ stocks: Stock[]; sectors: Sector[] }> {
    const [stocks, sectors] = await Promise.all([
      stockIds.length
        ? this.stocksRepository.find({
            where: { id: In(stockIds) },
            relations: { sector: true, sectors: true },
          })
        : Promise.resolve([]),
      sectorIds.length
        ? this.sectorsRepository.find({ where: { id: In(sectorIds) } })
        : Promise.resolve([]),
    ]);
    return { stocks, sectors };
  }

  async listFollowers(
    userId: string,
    viewerId: string,
    query: FollowListQueryDto,
  ): Promise<FeedPage<PublicUser>> {
    return this.listFollowGraph(userId, viewerId, query, 'followers');
  }

  async listFollowing(
    userId: string,
    viewerId: string,
    query: FollowListQueryDto,
  ): Promise<FeedPage<PublicUser>> {
    return this.listFollowGraph(userId, viewerId, query, 'following');
  }

  private async listFollowGraph(
    userId: string,
    viewerId: string,
    query: FollowListQueryDto,
    direction: 'followers' | 'following',
  ): Promise<FeedPage<PublicUser>> {
    await this.ensureListedUser(userId);
    const limit = query.limit ?? 10;
    if (await this.blocksService.areBlocked(viewerId, userId)) {
      return { items: [], limit, nextCursor: null };
    }

    const listedUser = direction === 'followers' ? 'follower' : 'followee';
    const listedCol =
      direction === 'followers' ? 'follow.follower_id' : 'follow.followee_id';
    const ownerCol =
      direction === 'followers' ? 'follow.followee_id' : 'follow.follower_id';

    const qb = this.userFollows
      .createQueryBuilder('follow')
      .innerJoinAndSelect(`follow.${listedUser}`, 'listed')
      .where(`${ownerCol} = :userId`, { userId })
      .andWhere('listed.deletion_status <> :deleted', {
        deleted: DeletionStatus.DELETED,
      });

    const hiddenIds = await this.blocksService.hiddenAuthorIds(viewerId);
    if (hiddenIds.length) {
      qb.andWhere(`${listedCol} NOT IN (:...hiddenIds)`, { hiddenIds });
    }

    this.applyFollowCursor(qb, listedCol, query.cursor);
    qb.orderBy('follow.created_at', 'DESC')
      .addOrderBy(listedCol, 'DESC')
      .take(limit + 1);

    const rows = await qb.getMany();
    const hasMore = rows.length > limit;
    const page = rows.slice(0, limit);
    const users = page.map((row) =>
      this.stripPassword(direction === 'followers' ? row.follower : row.followee),
    );
    const last = page[page.length - 1];
    const lastId =
      direction === 'followers' ? last?.followerId : last?.followeeId;
    return {
      items: users,
      limit,
      nextCursor:
        hasMore && last && lastId
          ? encodeFeedCursor(last.createdAt, lastId)
          : null,
    };
  }

  private applyFollowCursor(
    qb: SelectQueryBuilder<UserFollow>,
    idColumn: string,
    cursor?: string,
  ): void {
    if (!cursor) {
      return;
    }
    let parsed: { createdAt: string; id: string };
    try {
      parsed = decodeFeedCursor(cursor);
    } catch {
      throw new BadRequestException('Invalid cursor');
    }
    qb.andWhere(
      `(follow.created_at, ${idColumn}) < (:cursorAt, :cursorId)`,
      { cursorAt: parsed.createdAt, cursorId: parsed.id },
    );
  }

  private stripPassword(user: User): PublicUser {
    const { password: _password, ...safe } = user;
    return safe;
  }

  private async ensureUser(userId: string): Promise<void> {
    const exists = await this.usersRepository.existsBy({ id: userId });
    if (!exists) {
      throw new NotFoundException(`User ${userId} not found`);
    }
  }

  private async ensureListedUser(userId: string): Promise<void> {
    const user = await this.usersRepository.findOne({
      where: { id: userId },
      select: { id: true, deletionStatus: true },
    });
    if (!user || user.deletionStatus === DeletionStatus.DELETED) {
      throw new NotFoundException(`User ${userId} not found`);
    }
  }

  private async insertFollow<T extends object>(
    repo: Repository<T>,
    keys: object,
    countTable: 'users' | 'stocks' | 'sectors',
    countId: string,
    onCreated?: () => void,
  ): Promise<T> {
    const existing = await repo.findOne({ where: keys as never });
    if (existing) {
      return existing;
    }
    const saved = await repo.save(repo.create(keys as never));
    await this.adjustFollowerCount(repo, countTable, countId, 1);
    onCreated?.();
    return saved as T;
  }

  private async deleteFollow<T extends object>(
    repo: Repository<T>,
    keys: object,
    countTable: 'users' | 'stocks' | 'sectors',
    countId: string,
    actorId: string,
  ): Promise<void> {
    await this.ensureUser(actorId);
    const result = await repo.delete(keys as never);
    if (result.affected) {
      await this.adjustFollowerCount(repo, countTable, countId, -1);
    }
  }

  private async adjustFollowerCount(
    repo: Repository<object>,
    table: 'users' | 'stocks' | 'sectors',
    id: string,
    delta: number,
  ): Promise<void> {
    await repo.query(
      `UPDATE "${table}" SET follower_count = GREATEST(follower_count + $1, 0) WHERE id = $2`,
      [delta, id],
    );
  }
}
