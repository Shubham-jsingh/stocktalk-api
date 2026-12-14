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
  const userFollows = {
    findOne: jest.fn(),
    save: jest.fn(),
    update: jest.fn(),
    create: jest.fn((row) => row),
    delete: jest.fn(),
    query: jest.fn(),
    find: jest.fn(),
  };
  const sectorFollows = {
    findOne: jest.fn(),
    query: jest.fn(),
    find: jest.fn(),
  };
  const usersRepository = { existsBy: jest.fn(), find: jest.fn() };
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
    { areBlocked: jest.fn().mockResolvedValue(false) } as never,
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

  it('changes the notification level of only that follow', async () => {
    userFollows.update.mockResolvedValue({ affected: 1 });

    await expect(
      service.setNotificationLevel('user-1', 'user-2', NotificationLevel.NONE),
    ).resolves.toEqual({ level: 'none' });
    expect(userFollows.update).toHaveBeenCalledWith(
      { followerId: 'user-1', followeeId: 'user-2' },
      { notificationLevel: 'none' },
    );
  });

  it('rejects a notification level for someone you do not follow', async () => {
    userFollows.update.mockResolvedValue({ affected: 0 });

    await expect(
      service.setNotificationLevel('user-1', 'user-2', NotificationLevel.NONE),
    ).rejects.toThrow('You do not follow this user');
  });

  it('lists each followed user with their notification level', async () => {
    stockFollows.find.mockResolvedValue([]);
    sectorFollows.find.mockResolvedValue([]);
    userFollows.find.mockResolvedValue([
      { followeeId: 'user-2', notificationLevel: 'none' },
      { followeeId: 'user-3', notificationLevel: 'all' },
    ]);
    usersRepository.find.mockResolvedValue([
      { id: 'user-2', password: 'secret' },
      { id: 'user-3', password: 'secret' },
    ]);

    const { users } = await service.listFollows('user-1');

    expect(users).toEqual([
      { id: 'user-2', notificationLevel: 'none' },
      { id: 'user-3', notificationLevel: 'all' },
    ]);
  });
});
