import {
  BadRequestException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository, SelectQueryBuilder } from 'typeorm';
import {
  clampPageLimit,
  envPositiveInt,
  lifetimePageSize,
  POSTS_MAX_LIMIT_DEFAULT,
} from '../common/list-limits';
import { FeedPage } from '../common/types/feed-page';
import { BlocksService } from '../blocks/blocks.service';
import { FollowsService } from '../follows/follows.service';
import { NotificationsService } from '../notifications/notifications.service';
import { Sector } from '../stocks/entities/sector.entity';
import { Stock } from '../stocks/entities/stock.entity';
import { DeletionStatus, User } from '../users/entities/user.entity';
import { toPublicUser } from '../users/public-profile';
import { CreatePostDto } from './dto/create-post.dto';
import { FeedOrder, FeedQueryDto, FeedType } from './dto/feed-query.dto';
import { UpdatePostDto } from './dto/update-post.dto';
import { UserPostsQueryDto } from './dto/user-posts-query.dto';
import { Post } from './entities/post.entity';
import {
  decodeFeedCursor,
  nextLifetimeCursor,
  type FeedCursor,
} from './feed-cursor';
import { MentionsService } from './mentions.service';
import { pollEndsAt, PollsService } from './polls.service';

const POST_EDIT_WINDOW_MINUTES_DEFAULT = 30;

// Sentinel meaning "the filter matched nothing, return an empty page".
const EMPTY_FEED = Symbol('EMPTY_FEED');

interface FeedFilter {
  authorIds?: string[];
  sectorIds?: string[];
  stockIds?: string[];
  authorsRequired?: boolean;
}

const POST_RELATIONS = {
  author: true,
  sector: true,
  stock: { sector: true, sectors: true },
};

@Injectable()
export class PostsService {
  constructor(
    @InjectRepository(Post)
    private readonly postsRepository: Repository<Post>,
    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,
    @InjectRepository(Sector)
    private readonly sectorsRepository: Repository<Sector>,
    @InjectRepository(Stock)
    private readonly stocksRepository: Repository<Stock>,
    private readonly followsService: FollowsService,
    private readonly mentionsService: MentionsService,
    private readonly dataSource: DataSource,
    private readonly notificationsService: NotificationsService,
    private readonly blocksService: BlocksService,
    private readonly config: ConfigService,
    private readonly pollsService: PollsService,
  ) {}

  async create(authorId: string, dto: CreatePostDto): Promise<Post> {
    const authorExists = await this.usersRepository.existsBy({
      id: authorId,
    });
    if (!authorExists) {
      throw new NotFoundException(`User ${authorId} not found`);
    }

    if (dto.sectorId) {
      const sectorExists = await this.sectorsRepository.existsBy({
        id: dto.sectorId,
      });
      if (!sectorExists) {
        throw new NotFoundException(`Sector ${dto.sectorId} not found`);
      }
    }

    if (dto.stockId) {
      const stockExists = await this.stocksRepository.existsBy({
        id: dto.stockId,
      });
      if (!stockExists) {
        throw new NotFoundException(`Stock ${dto.stockId} not found`);
      }
    }

    const mentionedUserIds = await this.mentionsService.resolveIds(
      authorId,
      dto.mentionedUserIds,
    );

    const saved = await this.dataSource.transaction(async (manager) => {
      const posts = manager.getRepository(Post);
      const post = await posts.save(
        posts.create({
          authorId,
          title: dto.title,
          body: dto.body ?? '',
          imageUrl: dto.imageUrl ?? null,
          links: dto.links ?? [],
          sectorId: dto.sectorId ?? null,
          stockId: dto.stockId ?? null,
          pollEndsAt: dto.poll ? pollEndsAt(dto.poll) : null,
        }),
      );
      if (dto.poll) {
        await this.pollsService.createOptions(post.id, dto.poll, manager);
      }
      await this.mentionsService.replacePostMentions(
        post.id,
        mentionedUserIds,
        manager,
      );
      return post;
    });
    // After commit, so followers are never alerted about a rolled-back post.
    this.notificationsService.onPostCreated({
      ...saved,
      pollOptions: dto.poll?.options,
    });
    return this.findOne(saved.id, authorId);
  }

  async findOne(id: string, viewerId: string): Promise<Post> {
    const post = await this.postsRepository.findOne({
      where: { id },
      relations: POST_RELATIONS,
    });
    if (!post) {
      throw new NotFoundException(`Post ${id} not found`);
    }
    await this.blocksService.assertCanSeeAuthor(
      viewerId,
      post.authorId,
      `Post ${id} not found`,
    );
    this.prepareForViewer(post, viewerId);
    await this.mentionsService.attachToPosts([post]);
    await this.pollsService.attachToPosts([post], viewerId);
    return post;
  }

  // Only the author, and only while the post is editable (POST_EDIT_WINDOW_MINUTES).
  async update(id: string, actorId: string, dto: UpdatePostDto): Promise<Post> {
    const post = await this.findOne(id, actorId);

    if (post.authorId !== actorId) {
      throw new ForbiddenException('You can only edit your own posts');
    }
    if (!post.editableUntil) {
      throw new ForbiddenException(
        `A post can only be edited for ${this.editWindowMinutes()} minutes after it is posted`,
      );
    }

    const { mentionedUserIds: mentionedUserIdsDto, ...fields } = dto;
    if (Object.values(dto).every((value) => value === undefined)) {
      return post;
    }

    if (dto.sectorId) {
      const sectorExists = await this.sectorsRepository.existsBy({
        id: dto.sectorId,
      });
      if (!sectorExists) {
        throw new NotFoundException(`Sector ${dto.sectorId} not found`);
      }
    }

    if (dto.stockId) {
      const stockExists = await this.stocksRepository.existsBy({
        id: dto.stockId,
      });
      if (!stockExists) {
        throw new NotFoundException(`Stock ${dto.stockId} not found`);
      }
    }

    const mentionedUserIds = mentionedUserIdsDto
      ? await this.mentionsService.resolveIds(actorId, mentionedUserIdsDto)
      : undefined;

    await this.dataSource.transaction(async (manager) => {
      // Writes only these columns. Saving the loaded post instead would put back its
      // old stock and sector, and undo likes that arrived in the meantime.
      await manager
        .getRepository(Post)
        .update(id, { ...fields, editedAt: new Date() });
      if (mentionedUserIds) {
        await this.mentionsService.replacePostMentions(
          id,
          mentionedUserIds,
          manager,
        );
      }
    });
    return this.findOne(id, actorId);
  }

  // Paginated feed. Modes:
  //  - all: every post (optional sectorIds / stockIds filter)
  //  - following_users: posts authored by users the given user follows
  //  - following_sectors: posts in sectors the given user follows
  //  - following: posts from followed users, sectors, or stocks.
  //    If that set is empty, the latest posts overall are returned (fallback).
  async listByAuthor(
    authorId: string,
    viewerId: string,
    query: UserPostsQueryDto,
    showPolls: boolean,
  ): Promise<FeedPage<Post>> {
    await this.ensureListedUser(authorId);
    if (await this.blocksService.areBlocked(viewerId, authorId)) {
      return this.emptyFeed(
        clampPageLimit(query.limit, this.postsLifetimeMax()),
      );
    }
    const direction = query.order === FeedOrder.ASC ? 'ASC' : 'DESC';
    return this.loadFeed(
      { authorIds: [authorId], authorsRequired: true },
      query.limit,
      direction,
      query.cursor,
      viewerId,
      showPolls,
    );
  }

  async incrementView(
    postId: string,
    viewerId: string,
  ): Promise<{ id: string; viewCount: number }> {
    const post = await this.postsRepository.findOne({
      where: { id: postId },
      select: { id: true, authorId: true },
    });
    if (!post) {
      throw new NotFoundException(`Post ${postId} not found`);
    }
    await this.blocksService.assertCanSeeAuthor(
      viewerId,
      post.authorId,
      `Post ${postId} not found`,
    );

    const rows: Array<{ view_count: number }> = await this.postsRepository.query(
      `UPDATE "posts" SET view_count = view_count + 1 WHERE id = $1 RETURNING view_count`,
      [postId],
    );
    return { id: postId, viewCount: Number(rows[0]?.view_count ?? 0) };
  }

  // `showPolls` is false for apps too old to show a poll: they get none.
  async feed(
    viewerId: string,
    query: FeedQueryDto,
    showPolls: boolean,
  ): Promise<FeedPage<Post>> {
    const { feed, sectorIds, stockIds, order, cursor } = query;
    const direction = order === FeedOrder.ASC ? 'ASC' : 'DESC';

    if (feed === FeedType.FOLLOWING) {
      return this.followingFeed(
        viewerId,
        query.limit,
        direction,
        showPolls,
        cursor,
      );
    }

    const filter = await this.buildFeedFilter(feed, viewerId, sectorIds, stockIds);
    if (filter === EMPTY_FEED) {
      return this.emptyFeed(
        clampPageLimit(query.limit, this.postsLifetimeMax()),
      );
    }
    return this.loadFeed(
      filter,
      query.limit,
      direction,
      cursor,
      viewerId,
      showPolls,
    );
  }

  private async followingFeed(
    viewerId: string,
    requestedLimit: number,
    direction: 'ASC' | 'DESC',
    showPolls: boolean,
    cursor?: string,
  ): Promise<FeedPage<Post>> {
    await this.ensureUser(viewerId);
    const [authorIds, sectorIds, stockIds] = await Promise.all([
      this.followsService.getFollowedUserIds(viewerId),
      this.followsService.getFollowedSectorIds(viewerId),
      this.followsService.getFollowedStockIds(viewerId),
    ]);

    if (!authorIds.length && !sectorIds.length && !stockIds.length) {
      const latest = await this.loadFeed(
        null,
        requestedLimit,
        direction,
        cursor,
        viewerId,
        showPolls,
      );
      return { ...latest, fallback: true };
    }

    const matched = await this.loadFeed(
      { authorIds, sectorIds, stockIds },
      requestedLimit,
      direction,
      cursor,
      viewerId,
      showPolls,
    );
    if (matched.items.length === 0 && !cursor) {
      const latest = await this.loadFeed(
        null,
        requestedLimit,
        direction,
        undefined,
        viewerId,
        showPolls,
      );
      return { ...latest, fallback: true };
    }
    return matched;
  }

  private async loadFeed(
    filter: FeedFilter | null,
    requestedLimit: number,
    direction: 'ASC' | 'DESC',
    cursor: string | undefined,
    viewerId: string,
    showPolls: boolean,
  ): Promise<FeedPage<Post>> {
    const parsed = this.parseCursor(cursor);
    const lifetimeMax = this.postsLifetimeMax();
    const consumed = parsed?.consumed ?? 0;
    const limit = lifetimePageSize(requestedLimit, consumed, lifetimeMax);
    if (limit <= 0) {
      return this.emptyFeed(0);
    }

    const qb = this.postsRepository
      .createQueryBuilder('post')
      .leftJoinAndSelect('post.author', 'author')
      .leftJoinAndSelect('post.sector', 'sector')
      .leftJoinAndSelect('post.stock', 'stock')
      .leftJoinAndSelect('stock.sector', 'stockSector')
      .leftJoinAndSelect('stock.sectors', 'stockSectors');

    this.applyFeedFilter(qb, filter);
    const hiddenIds = await this.blocksService.hiddenAuthorIds(viewerId);
    if (hiddenIds.length) {
      qb.andWhere('post.author_id NOT IN (:...hiddenIds)', { hiddenIds });
    }
    if (!showPolls) {
      qb.andWhere('post.poll_ends_at IS NULL');
    }
    this.applyCursor(qb, parsed, direction);
    qb.orderBy('post.created_at', direction)
      .addOrderBy('post.id', direction)
      .take(limit + 1);

    const rows = await qb.getMany();
    const hasMore = rows.length > limit;
    const items = rows
      .slice(0, limit)
      .map((post) => this.prepareForViewer(post, viewerId));
    await this.mentionsService.attachToPosts(items);
    await this.pollsService.attachToPosts(items, viewerId);
    const last = items[items.length - 1];
    return {
      items,
      limit,
      nextCursor: nextLifetimeCursor(
        last,
        consumed + items.length,
        lifetimeMax,
        hasMore,
      ),
    };
  }

  private applyFeedFilter(
    qb: SelectQueryBuilder<Post>,
    filter: FeedFilter | null,
  ): void {
    if (!filter) {
      return;
    }
    if (filter.authorsRequired && filter.authorIds?.length) {
      qb.andWhere('post.author_id IN (:...authorIds)', {
        authorIds: filter.authorIds,
      });
    }
    const branches: string[] = [];
    if (!filter.authorsRequired && filter.authorIds?.length) {
      branches.push('post.author_id IN (:...authorIds)');
    }
    if (filter.sectorIds?.length) {
      branches.push('post.sector_id IN (:...sectorIds)');
    }
    if (filter.stockIds?.length) {
      branches.push('post.stock_id IN (:...stockIds)');
    }
    if (!branches.length) {
      if (!filter.authorsRequired) {
        qb.andWhere('1 = 0');
      }
      return;
    }
    qb.andWhere(`(${branches.join(' OR ')})`, {
      authorIds: filter.authorIds ?? [],
      sectorIds: filter.sectorIds ?? [],
      stockIds: filter.stockIds ?? [],
    });
  }

  private parseCursor(cursor?: string): FeedCursor | undefined {
    if (!cursor) {
      return undefined;
    }
    try {
      return decodeFeedCursor(cursor);
    } catch {
      throw new BadRequestException('Invalid cursor');
    }
  }

  private applyCursor(
    qb: SelectQueryBuilder<Post>,
    parsed: FeedCursor | undefined,
    direction: 'ASC' | 'DESC',
  ): void {
    if (!parsed) {
      return;
    }
    const op = direction === 'ASC' ? '>' : '<';
    qb.andWhere(`(post.created_at, post.id) ${op} (:cursorAt, :cursorId)`, {
      cursorAt: parsed.createdAt,
      cursorId: parsed.id,
    });
  }

  private emptyFeed(limit: number): FeedPage<Post> {
    return { items: [], limit, nextCursor: null };
  }

  private prepareForViewer(post: Post, viewerId: string): Post {
    if (post.author) {
      post.author = toPublicUser(post.author) as User;
    }
    post.viewCount = Number(post.viewCount ?? 0);
    if (post.authorId === viewerId) {
      const until =
        post.createdAt.getTime() + this.editWindowMinutes() * 60_000;
      if (until > Date.now()) {
        post.editableUntil = new Date(until);
      }
    }
    return post;
  }

  private editWindowMinutes(): number {
    return envPositiveInt(
      this.config,
      'POST_EDIT_WINDOW_MINUTES',
      POST_EDIT_WINDOW_MINUTES_DEFAULT,
    );
  }

  private async buildFeedFilter(
    feed: FeedType,
    viewerId: string,
    sectorIds?: string[],
    stockIds?: string[],
  ): Promise<FeedFilter | typeof EMPTY_FEED | null> {
    if (feed === FeedType.ALL) {
      if (!sectorIds?.length && !stockIds?.length) {
        return null;
      }
      return { sectorIds, stockIds };
    }

    await this.ensureUser(viewerId);

    if (feed === FeedType.FOLLOWING_USERS) {
      const authorIds = await this.followsService.getFollowedUserIds(viewerId);
      if (!authorIds.length) {
        return EMPTY_FEED;
      }
      return { authorIds, sectorIds, stockIds, authorsRequired: true };
    }

    const followedSectors =
      await this.followsService.getFollowedSectorIds(viewerId);
    if (!followedSectors.length) {
      return EMPTY_FEED;
    }
    const narrowed = sectorIds?.length
      ? followedSectors.filter((id) => sectorIds.includes(id))
      : followedSectors;
    if (!narrowed.length && !stockIds?.length) {
      return EMPTY_FEED;
    }
    return { sectorIds: narrowed, stockIds };
  }

  private postsLifetimeMax(): number {
    return envPositiveInt(
      this.config,
      'POSTS_MAX_LIMIT',
      POSTS_MAX_LIMIT_DEFAULT,
    );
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
}
