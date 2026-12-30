import { expectPublicOnly, fullUser } from '../../test/full-user';
import { NotificationLevel } from './entities/user-follow.entity';
import { FollowsService } from './follows.service';

// Keep firebase-admin (ESM deps) out of the unit test.
jest.mock('../notifications/notifications.service', () => ({ NotificationsService: class {} }));

describe('FollowsService follower counts', () => {
  const stockFollows = {
    findOne: jest.fn(),
    save: jest.fn(),
    create: jest.fn((row) => row),
    delete: jest.fn(),
    query: jest.fn(),
    find: jest.fn(),
  };
  const followQb = {
    innerJoinAndSelect: jest.fn(),
    where: jest.fn(),
    andWhere: jest.fn(),
    orderBy: jest.fn(),
    addOrderBy: jest.fn(),
    take: jest.fn(),
    getMany: jest.fn().mockResolvedValue([]),
  };
  followQb.innerJoinAndSelect.mockReturnValue(followQb);
  followQb.where.mockReturnValue(followQb);
  followQb.andWhere.mockReturnValue(followQb);
  followQb.orderBy.mockReturnValue(followQb);
  followQb.addOrderBy.mockReturnValue(followQb);
  followQb.take.mockReturnValue(followQb);

  const userFollows = {
    findOne: jest.fn(),
    save: jest.fn(),
    update: jest.fn(),
    create: jest.fn((row) => row),
    delete: jest.fn(),
    query: jest.fn(),
    find: jest.fn(),
    createQueryBuilder: jest.fn(() => followQb),
  };
  const sectorFollows = {
    findOne: jest.fn(),
    query: jest.fn(),
    find: jest.fn(),
  };
  const usersRepository = { existsBy: jest.fn(), find: jest.fn(), findOne: jest.fn() };
  const stocksRepository = { existsBy: jest.fn(), find: jest.fn() };
  const sectorsRepository = { existsBy: jest.fn(), find: jest.fn() };
  const notificationsService = { onUserFollowed: jest.fn() };

  const service = new FollowsService(
    userFollows as never,
    stockFollows as never,
    sectorFollows as never,
    usersRepository as never,
    stocksRepository as never,
    sectorsRepository as never,
    notificationsService as never,
    {
      areBlocked: jest.fn().mockResolvedValue(false),
      hiddenAuthorIds: jest.fn().mockResolvedValue([]),
    } as never,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    usersRepository.existsBy.mockResolvedValue(true);
    stockFollows.query.mockResolvedValue([]);
    userFollows.query.mockResolvedValue([]);
  });

  it('increments the stock follower count only when the follow is new', async () => {
    stocksRepository.existsBy.mockResolvedValue(true);
    stockFollows.findOne.mockResolvedValue(null);
    stockFollows.save.mockImplementation(async (row) => row);

    await service.followStock('user-1', 'stock-1');

    expect(stockFollows.query).toHaveBeenCalledWith(
      expect.stringContaining('UPDATE "stocks"'),
      [1, 'stock-1'],
    );
  });

  it('does not change the count when the follow already exists', async () => {
    stocksRepository.existsBy.mockResolvedValue(true);
    stockFollows.findOne.mockResolvedValue({ userId: 'user-1', stockId: 'stock-1' });

    await service.followStock('user-1', 'stock-1');

    expect(stockFollows.save).not.toHaveBeenCalled();
    expect(stockFollows.query).not.toHaveBeenCalled();
  });

  it('decrements the user follower count when a follow is removed', async () => {
    userFollows.delete.mockResolvedValue({ affected: 1 });

    await service.unfollowUser('user-1', 'user-2');

    expect(userFollows.query).toHaveBeenCalledWith(
      expect.stringContaining('UPDATE "users"'),
      [-1, 'user-2'],
    );
  });

  it('rejects following a blocked user', async () => {
    const blocks = { areBlocked: jest.fn().mockResolvedValue(true) };
    const blockedService = new FollowsService(
      userFollows as never,
      stockFollows as never,
      sectorFollows as never,
      usersRepository as never,
      stocksRepository as never,
      sectorsRepository as never,
      notificationsService as never,
      blocks as never,
    );
    await expect(blockedService.followUser('user-1', 'user-2')).rejects.toThrow(
      'You cannot follow this user',
    );
  });

  it('alerts the followed user only when the follow is new', async () => {
    userFollows.findOne.mockResolvedValueOnce(null);
    userFollows.save.mockImplementation(async (row) => row);

    await service.followUser('user-1', 'user-2');
    expect(notificationsService.onUserFollowed).toHaveBeenCalledWith(
      'user-1',
      'user-2',
    );

    notificationsService.onUserFollowed.mockClear();
    userFollows.findOne.mockResolvedValueOnce({
      followerId: 'user-1',
      followeeId: 'user-2',
    });
    await service.followUser('user-1', 'user-2');
    expect(notificationsService.onUserFollowed).not.toHaveBeenCalled();
  });

  it('returns an empty follower list when the viewer is blocked', async () => {
    usersRepository.findOne.mockResolvedValue({
      id: 'user-2',
      deletionStatus: 'ACTIVE',
    });
    const blocks = {
      areBlocked: jest.fn().mockResolvedValue(true),
      hiddenAuthorIds: jest.fn(),
    };
    const blockedService = new FollowsService(
      userFollows as never,
      stockFollows as never,
      sectorFollows as never,
      usersRepository as never,
      stocksRepository as never,
      sectorsRepository as never,
      notificationsService as never,
      blocks as never,
    );

    await expect(
      blockedService.listFollowers('user-2', 'user-1', { limit: 10 }),
    ).resolves.toEqual({ items: [], limit: 10, nextCursor: null });
    expect(userFollows.createQueryBuilder).not.toHaveBeenCalled();
  });

  it('hides private fields in the follower and following lists', async () => {
    usersRepository.findOne.mockResolvedValue({
      id: 'user-2',
      deletionStatus: 'ACTIVE',
    });
    followQb.getMany.mockResolvedValue([
      {
        followerId: 'a',
        followeeId: 'b',
        follower: fullUser('a'),
        followee: fullUser('b'),
        createdAt: new Date(),
      },
    ]);

    const followers = await service.listFollowers('user-2', 'user-1', {
      limit: 10,
    });
    const following = await service.listFollowing('user-2', 'user-1', {
      limit: 10,
    });

    expectPublicOnly(followers.items[0], 'a');
    expectPublicOnly(following.items[0], 'b');
  });

  it('hides private fields of the users you follow', async () => {
    stockFollows.find.mockResolvedValue([]);
    sectorFollows.find.mockResolvedValue([]);
    userFollows.find.mockResolvedValue([
      { followeeId: 'a', notificationLevel: NotificationLevel.NONE },
    ]);
    usersRepository.find.mockResolvedValue([fullUser('a')]);

    const { users } = await service.listFollows('user-1');

    expectPublicOnly(users[0], 'a');
    expect(users[0].notificationLevel).toBe(NotificationLevel.NONE);
  });

  it("returns another user's watched stocks and sectors", async () => {
    usersRepository.findOne.mockResolvedValue({
      id: 'user-2',
      deletionStatus: 'ACTIVE',
    });
    stockFollows.find.mockResolvedValue([
      { userId: 'user-2', stockId: 'stock-1' },
    ]);
    sectorFollows.find.mockResolvedValue([
      { userId: 'user-2', sectorId: 'sector-1' },
    ]);
    stocksRepository.find.mockResolvedValue([{ id: 'stock-1' }]);
    sectorsRepository.find.mockResolvedValue([{ id: 'sector-1' }]);

    await expect(service.listWatchlist('user-2', 'user-1')).resolves.toEqual({
      stocks: [{ id: 'stock-1' }],
      sectors: [{ id: 'sector-1' }],
    });
    expect(stockFollows.find).toHaveBeenCalledWith(
      expect.objectContaining({ where: { userId: 'user-2' } }),
    );
  });

  it('returns an empty watchlist when the viewer is blocked', async () => {
    usersRepository.findOne.mockResolvedValue({
      id: 'user-2',
      deletionStatus: 'ACTIVE',
    });
    const blockedService = new FollowsService(
      userFollows as never,
      stockFollows as never,
      sectorFollows as never,
      usersRepository as never,
      stocksRepository as never,
      sectorsRepository as never,
      notificationsService as never,
      { areBlocked: jest.fn().mockResolvedValue(true) } as never,
    );

    await expect(
      blockedService.listWatchlist('user-2', 'user-1'),
    ).resolves.toEqual({ stocks: [], sectors: [] });
    expect(stockFollows.find).not.toHaveBeenCalled();
  });

  it('404s the watchlist of a deleted user', async () => {
    usersRepository.findOne.mockResolvedValue({
      id: 'user-2',
      deletionStatus: 'DELETED',
    });
    await expect(service.listWatchlist('user-2', 'user-1')).rejects.toThrow(
      'not found',
    );
  });
});
