import 'reflect-metadata';
import { expectPublicOnly, fullUser } from '../../test/full-user';
import { FeedOrder, FeedType } from './dto/feed-query.dto';
import { encodeFeedCursor } from './feed-cursor';
import { PostsService } from './posts.service';

// Keep firebase-admin (ESM deps) out of the unit test.
jest.mock('../notifications/notifications.service', () => ({
  NotificationsService: class {},
}));

function queryBuilder(rows: unknown[]) {
  const qb = {
    leftJoinAndSelect: jest.fn(),
    andWhere: jest.fn(),
    orderBy: jest.fn(),
    addOrderBy: jest.fn(),
    take: jest.fn(),
    getMany: jest.fn().mockResolvedValue(rows),
  };
  qb.leftJoinAndSelect.mockReturnValue(qb);
  qb.andWhere.mockReturnValue(qb);
  qb.orderBy.mockReturnValue(qb);
  qb.addOrderBy.mockReturnValue(qb);
  qb.take.mockReturnValue(qb);
  return qb;
}

describe('PostsService feed', () => {
  const postsRepository = {
    createQueryBuilder: jest.fn(),
    findOne: jest.fn(),
    query: jest.fn(),
  };
  const usersRepository = { existsBy: jest.fn(), findOne: jest.fn() };
  const sectorsRepository = { existsBy: jest.fn() };
  const stocksRepository = { existsBy: jest.fn() };
  const followsService = {
    getFollowedUserIds: jest.fn(),
    getFollowedSectorIds: jest.fn(),
    getFollowedStockIds: jest.fn(),
  };
  const mentionsService = {
    attachToPosts: jest.fn().mockResolvedValue(undefined),
  };
  const dataSource = {};

  const blocksService = {
    hiddenAuthorIds: jest.fn().mockResolvedValue([]),
    areBlocked: jest.fn().mockResolvedValue(false),
    assertCanSeeAuthor: jest.fn().mockResolvedValue(undefined),
  };
  const configService = { get: jest.fn().mockReturnValue(undefined) };
  const pollsService = { attachToPosts: jest.fn() };

  const service = new PostsService(
    postsRepository as never,
    usersRepository as never,
    sectorsRepository as never,
    stocksRepository as never,
    followsService as never,
    mentionsService as never,
    dataSource as never,
    { onPostCreated: jest.fn() } as never,
    blocksService as never,
    configService as never,
    pollsService as never,
  );

  const query = { limit: 10, order: FeedOrder.DESC };

  beforeEach(() => {
    jest.clearAllMocks();
    configService.get.mockReturnValue(undefined);
    usersRepository.existsBy.mockResolvedValue(true);
    postsRepository.createQueryBuilder.mockReturnValue(
      queryBuilder([
        {
          id: 'p1',
          createdAt: new Date('2026-01-01T00:00:00.000Z'),
          author: { password: 'secret' },
          viewCount: 7,
        },
      ]),
    );
  });

  it('loads the default feed with keyset order and hides the author password', async () => {
    const result = await service.feed(
      'user-1',
      {
        feed: FeedType.ALL,
        ...query,
      },
      true,
    );

    const qb = postsRepository.createQueryBuilder.mock.results[0].value;
    expect(qb.orderBy).toHaveBeenCalledWith('post.created_at', 'DESC');
    expect(qb.take).toHaveBeenCalledWith(11);
    expect(result.items).toHaveLength(1);
    expect(result.nextCursor).toBeNull();
    expect(result.items[0].author.password).toBeUndefined();
    expect(result.items[0].viewCount).toBe(7);
  });

  it('hides private author fields in the feed and on a single post', async () => {
    postsRepository.createQueryBuilder.mockReturnValue(
      queryBuilder([
        { id: 'p1', createdAt: new Date(), author: fullUser('a') },
      ]),
    );
    postsRepository.findOne.mockResolvedValue({
      id: 'p1',
      authorId: 'a',
      author: fullUser('a'),
    });

    const page = await service.feed(
      'viewer',
      { feed: FeedType.ALL, ...query },
      true,
    );
    const post = await service.findOne('p1', 'viewer');

    expectPublicOnly(page.items[0].author, 'a');
    expectPublicOnly(post.author, 'a');
  });

  it('leaves polls out of every list for an app too old to show them', async () => {
    const noPolls = 'post.poll_ends_at IS NULL';
    const conditions = () =>
      postsRepository.createQueryBuilder.mock.results.map(({ value }) =>
        value.andWhere.mock.calls.some(([sql]: [string]) => sql === noPolls),
      );
    usersRepository.findOne.mockResolvedValue({ id: 'author-1' });
    followsService.getFollowedUserIds.mockResolvedValue(['a']);
    followsService.getFollowedSectorIds.mockResolvedValue(['s']);
    followsService.getFollowedStockIds.mockResolvedValue([]);
    const everyList = async (showPolls: boolean) => {
      for (const feed of Object.values(FeedType)) {
        // Nothing followed has posts: "following" then falls back to the latest.
        postsRepository.createQueryBuilder.mockImplementation(() =>
          queryBuilder([]),
        );
        await service.feed('user-1', { feed, ...query }, showPolls);
      }
      await service.listByAuthor('author-1', 'user-1', query, showPolls);
    };

    await everyList(false);
    expect(conditions()).toHaveLength(Object.values(FeedType).length + 2);
    expect(conditions()).not.toContain(false);

    postsRepository.createQueryBuilder.mockClear();
    await everyList(true);
    expect(conditions()).not.toContain(true);
  });

  it('returns a next cursor when more than one page of posts exists', async () => {
    postsRepository.createQueryBuilder.mockReturnValue(
      queryBuilder([
        {
          id: 'p1',
          createdAt: new Date('2026-01-02T00:00:00.000Z'),
          author: {},
        },
        {
          id: 'p2',
          createdAt: new Date('2026-01-01T00:00:00.000Z'),
          author: {},
        },
      ]),
    );

    const result = await service.feed(
      'user-1',
      {
        feed: FeedType.ALL,
        limit: 1,
        order: FeedOrder.DESC,
      },
      true,
    );

    expect(result.items).toHaveLength(1);
    expect(result.nextCursor).toEqual(expect.any(String));
  });

  it('falls back to the latest posts when the user follows nobody', async () => {
    followsService.getFollowedUserIds.mockResolvedValue([]);
    followsService.getFollowedSectorIds.mockResolvedValue([]);
    followsService.getFollowedStockIds.mockResolvedValue([]);

    const result = await service.feed(
      'user-1',
      {
        feed: FeedType.FOLLOWING,
        ...query,
      },
      true,
    );

    expect(result.fallback).toBe(true);
    expect(postsRepository.createQueryBuilder).toHaveBeenCalledTimes(1);
  });

  it('falls back when followed targets have no posts', async () => {
    followsService.getFollowedUserIds.mockResolvedValue(['user-2']);
    followsService.getFollowedSectorIds.mockResolvedValue([]);
    followsService.getFollowedStockIds.mockResolvedValue([]);
    postsRepository.createQueryBuilder
      .mockReturnValueOnce(queryBuilder([]))
      .mockReturnValueOnce(
        queryBuilder([
          {
            id: 'latest',
            createdAt: new Date('2026-01-01T00:00:00.000Z'),
            author: {},
          },
        ]),
      );

    const result = await service.feed(
      'user-1',
      {
        feed: FeedType.FOLLOWING,
        ...query,
      },
      true,
    );

    expect(result.fallback).toBe(true);
    expect(result.items[0].id).toBe('latest');
  });

  it('returns an empty page for following_users when the user follows nobody', async () => {
    followsService.getFollowedUserIds.mockResolvedValue([]);

    const result = await service.feed(
      'user-1',
      {
        feed: FeedType.FOLLOWING_USERS,
        ...query,
      },
      true,
    );

    expect(result).toEqual({ items: [], limit: 10, nextCursor: null });
    expect(postsRepository.createQueryBuilder).not.toHaveBeenCalled();
  });

  it('clamps the first page to POSTS_MAX_LIMIT and stops paging at the lifetime cap', async () => {
    configService.get.mockImplementation((key: string) =>
      key === 'POSTS_MAX_LIMIT' ? '200' : undefined,
    );

    await service.feed(
      'user-1',
      {
        feed: FeedType.ALL,
        limit: 1000,
        order: FeedOrder.DESC,
      },
      true,
    );

    expect(
      postsRepository.createQueryBuilder.mock.results[0].value.take,
    ).toHaveBeenCalledWith(201);

    postsRepository.createQueryBuilder.mockReturnValue(
      queryBuilder(
        Array.from({ length: 6 }, (_, i) => ({
          id: `p${i}`,
          createdAt: new Date('2026-01-01T00:00:00.000Z'),
          author: {},
        })),
      ),
    );

    const lastPage = await service.feed(
      'user-1',
      {
        feed: FeedType.ALL,
        limit: 10,
        order: FeedOrder.DESC,
        cursor: encodeFeedCursor(
          new Date('2026-01-02T00:00:00.000Z'),
          'prev',
          195,
        ),
      },
      true,
    );

    expect(
      postsRepository.createQueryBuilder.mock.results[1].value.take,
    ).toHaveBeenCalledWith(6);
    expect(lastPage.items).toHaveLength(5);
    expect(lastPage.nextCursor).toBeNull();
  });

  it('returns a user profile post page and hides blocked profiles', async () => {
    usersRepository.findOne.mockResolvedValue({
      id: 'author-1',
      deletionStatus: 'ACTIVE',
    });

    const result = await service.listByAuthor(
      'author-1',
      'user-1',
      {
        limit: 10,
        order: FeedOrder.DESC,
      },
      true,
    );
    expect(result.items).toHaveLength(1);

    blocksService.areBlocked.mockResolvedValueOnce(true);
    const empty = await service.listByAuthor(
      'author-1',
      'user-1',
      {
        limit: 10,
        order: FeedOrder.DESC,
      },
      true,
    );
    expect(empty).toEqual({ items: [], limit: 10, nextCursor: null });
  });

  it('increments view_count when the viewer can see the post', async () => {
    postsRepository.findOne.mockResolvedValue({
      id: 'p1',
      authorId: 'author-1',
    });
    postsRepository.query.mockResolvedValue([{ view_count: 4 }]);

    await expect(service.incrementView('p1', 'user-1')).resolves.toEqual({
      id: 'p1',
      viewCount: 4,
    });
    expect(postsRepository.query).toHaveBeenCalledWith(
      expect.stringContaining('view_count = view_count + 1'),
      ['p1'],
    );
  });
});

describe('PostsService update', () => {
  const MINUTE = 60_000;
  const posts = { findOne: jest.fn(), update: jest.fn() };
  const exists = { existsBy: jest.fn().mockResolvedValue(true) };
  const mentions = {
    attachToPosts: jest.fn(),
    resolveIds: jest.fn((_author: string, ids: string[]) => ids),
    replacePostMentions: jest.fn(),
  };
  const config = { get: jest.fn() };
  const manager = { getRepository: () => posts };
  const service = new PostsService(
    posts as never,
    exists as never,
    exists as never,
    exists as never,
    {} as never,
    mentions as never,
    {
      transaction: (work: (m: unknown) => Promise<void>) => work(manager),
    } as never,
    {} as never,
    { assertCanSeeAuthor: jest.fn() } as never,
    config as never,
    { attachToPosts: jest.fn() } as never,
  );

  const postedMinutesAgo = (minutes: number) =>
    posts.findOne.mockImplementation(() =>
      Promise.resolve({
        id: 'p1',
        authorId: 'a',
        createdAt: new Date(Date.now() - minutes * MINUTE),
      }),
    );

  beforeEach(() => {
    jest.clearAllMocks();
    config.get.mockReturnValue(undefined);
    postedMinutesAgo(0);
  });

  it('writes only what was sent, and when it was edited', async () => {
    await service.update('p1', 'a', { stockId: null, imageUrl: null });

    expect(posts.update).toHaveBeenCalledWith('p1', {
      stockId: null,
      imageUrl: null,
      editedAt: expect.any(Date),
    });
    expect(mentions.replacePostMentions).not.toHaveBeenCalled();
  });

  it('replaces the mentions when they are sent', async () => {
    await service.update('p1', 'a', { body: 'hi', mentionedUserIds: [] });

    expect(mentions.replacePostMentions).toHaveBeenCalledWith(
      'p1',
      [],
      manager,
    );
  });

  it('does not mark a post as edited when nothing was sent', async () => {
    await service.update('p1', 'a', {});

    expect(posts.update).not.toHaveBeenCalled();
  });

  it('refuses anyone but the author', async () => {
    await expect(service.update('p1', 'b', { body: 'x' })).rejects.toThrow(
      'You can only edit your own posts',
    );
  });

  it('stops after 30 minutes by default', async () => {
    postedMinutesAgo(29);
    await expect(
      service.update('p1', 'a', { body: 'x' }),
    ).resolves.toBeDefined();

    postedMinutesAgo(31);
    await expect(service.update('p1', 'a', { body: 'x' })).rejects.toThrow(
      'only be edited for 30 minutes',
    );
  });

  it('takes the limit from POST_EDIT_WINDOW_MINUTES', async () => {
    config.get.mockImplementation((key: string) =>
      key === 'POST_EDIT_WINDOW_MINUTES' ? '60' : undefined,
    );
    postedMinutesAgo(59);
    await expect(
      service.update('p1', 'a', { body: 'x' }),
    ).resolves.toBeDefined();

    postedMinutesAgo(61);
    await expect(service.update('p1', 'a', { body: 'x' })).rejects.toThrow(
      'only be edited for 60 minutes',
    );
  });

  it('tells only the author until when a post can be edited', async () => {
    const mine = await service.findOne('p1', 'a');
    const theirs = await service.findOne('p1', 'b');

    expect(mine.editableUntil).toEqual(
      new Date(mine.createdAt.getTime() + 30 * MINUTE),
    );
    expect(theirs.editableUntil).toBeUndefined();

    postedMinutesAgo(31);
    expect((await service.findOne('p1', 'a')).editableUntil).toBeUndefined();
  });
});
