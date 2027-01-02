import { DevicePlatform } from './entities/device-token.entity';
import { NotificationType } from './entities/notification.entity';
import { NotificationsService } from './notifications.service';

// Keep firebase-admin (ESM deps) out of the unit test.
jest.mock('./push.service', () => ({ PushService: class {} }));

// Event hooks run in the background; wait for the queued work to settle.
const flush = () => new Promise((resolve) => setImmediate(resolve));

describe('NotificationsService events', () => {
  const listQb = {
    leftJoinAndSelect: jest.fn(),
    where: jest.fn(),
    andWhere: jest.fn(),
    orderBy: jest.fn(),
    addOrderBy: jest.fn(),
    take: jest.fn(),
    getMany: jest.fn().mockResolvedValue([]),
    getCount: jest.fn().mockResolvedValue(0),
  };
  listQb.leftJoinAndSelect.mockReturnValue(listQb);
  listQb.where.mockReturnValue(listQb);
  listQb.andWhere.mockReturnValue(listQb);
  listQb.orderBy.mockReturnValue(listQb);
  listQb.addOrderBy.mockReturnValue(listQb);
  listQb.take.mockReturnValue(listQb);

  const notifications = {
    create: jest.fn((row) => row),
    save: jest.fn(async (row) => ({ id: 'n-1', ...row })),
    exists: jest.fn(),
    query: jest.fn(),
    update: jest.fn(),
    createQueryBuilder: jest.fn(() => listQb),
  };
  const deviceTokens = { query: jest.fn() };
  const postsRepository = { findOne: jest.fn() };
  const usersRepository = {
    findOne: jest.fn().mockResolvedValue({ username: 'rahul', fullName: null }),
  };
  const pushService = {
    sendToUsers: jest.fn(),
    sendToFollowersOf: jest.fn(),
  };

  const configService = { get: jest.fn().mockReturnValue(undefined) };

  const service = new NotificationsService(
    notifications as never,
    deviceTokens as never,
    postsRepository as never,
    usersRepository as never,
    pushService as never,
    { areBlocked: jest.fn().mockResolvedValue(false) } as never,
    configService as never,
  );

  const comment = {
    id: 'c-1',
    postId: 'p-1',
    authorId: 'commenter',
    parentId: null,
    body: 'Nice call',
  };

  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('alerts the post owner about a top-level comment', async () => {
    postsRepository.findOne.mockResolvedValue({ id: 'p-1', authorId: 'owner' });

    service.onCommentCreated(comment);
    await flush();

    expect(notifications.save).toHaveBeenCalledWith(
      expect.objectContaining({
        recipientId: 'owner',
        actorId: 'commenter',
        type: NotificationType.POST_COMMENT,
        postId: 'p-1',
        commentId: 'c-1',
      }),
    );
    expect(pushService.sendToUsers).toHaveBeenCalledWith(
      ['owner'],
      expect.objectContaining({ title: 'rahul commented on your post' }),
    );
  });

  it('ignores replies to comments', async () => {
    service.onCommentCreated({ ...comment, parentId: 'c-0' });
    await flush();

    expect(postsRepository.findOne).not.toHaveBeenCalled();
    expect(notifications.save).not.toHaveBeenCalled();
  });

  it('does not alert when commenter and owner are blocked', async () => {
    const blocksService = { areBlocked: jest.fn().mockResolvedValue(true) };
    const blocked = new NotificationsService(
      notifications as never,
      deviceTokens as never,
      postsRepository as never,
      usersRepository as never,
      pushService as never,
      blocksService as never,
      configService as never,
    );
    postsRepository.findOne.mockResolvedValue({ id: 'p-1', authorId: 'owner' });
    blocked.onCommentCreated(comment);
    await flush();
    expect(notifications.save).not.toHaveBeenCalled();
  });

  it('does not alert users about their own comments', async () => {
    postsRepository.findOne.mockResolvedValue({
      id: 'p-1',
      authorId: 'commenter',
    });

    service.onCommentCreated(comment);
    await flush();

    expect(notifications.save).not.toHaveBeenCalled();
    expect(pushService.sendToUsers).not.toHaveBeenCalled();
  });

  it('skips a repeat follow alert inside the dedupe window', async () => {
    notifications.exists.mockResolvedValue(true);

    service.onUserFollowed('fan', 'creator');
    await flush();

    expect(notifications.save).not.toHaveBeenCalled();
    expect(pushService.sendToUsers).not.toHaveBeenCalled();
  });

  it('alerts a user about a new follower', async () => {
    notifications.exists.mockResolvedValue(false);

    service.onUserFollowed('fan', 'creator');
    await flush();

    expect(notifications.save).toHaveBeenCalledWith(
      expect.objectContaining({
        recipientId: 'creator',
        actorId: 'fan',
        type: NotificationType.NEW_FOLLOWER,
      }),
    );
    expect(pushService.sendToUsers).toHaveBeenCalledWith(
      ['creator'],
      expect.objectContaining({ body: 'rahul started following you' }),
    );
  });

  it('fans a new post out to followers and pushes only when someone follows', async () => {
    notifications.query.mockResolvedValueOnce([]);
    service.onPostCreated({ id: 'p-1', authorId: 'creator', title: 'Hi' });
    await flush();
    expect(pushService.sendToFollowersOf).not.toHaveBeenCalled();

    notifications.query.mockResolvedValueOnce([{ id: 'n-1' }, { id: 'n-2' }]);
    service.onPostCreated({ id: 'p-1', authorId: 'creator', title: 'Hi' });
    await flush();
    expect(notifications.query).toHaveBeenLastCalledWith(
      expect.stringContaining('FROM user_follows'),
      ['creator', NotificationType.FOLLOWED_USER_POST, 'p-1'],
    );
    expect(pushService.sendToFollowersOf).toHaveBeenCalledWith(
      'creator',
      expect.objectContaining({ title: 'rahul shared a new post' }),
      false,
    );
  });

  it('never throws when delivery fails', async () => {
    postsRepository.findOne.mockRejectedValue(new Error('db down'));

    expect(() => service.onCommentCreated(comment)).not.toThrow();
    await flush();
  });

  it('puts the post image and first link into the follower push', async () => {
    notifications.query.mockResolvedValueOnce([{ id: 'n-1' }]);

    service.onPostCreated({
      id: 'p-1',
      authorId: 'creator',
      title: 'NVDA update',
      imageUrl: 'https://img.example/chart.png',
      links: ['https://www.tradingview.com/symbols/NASDAQ-NVDA/'],
    });
    await flush();

    expect(pushService.sendToFollowersOf).toHaveBeenCalledWith(
      'creator',
      expect.objectContaining({
        body: 'NVDA update\n🔗 tradingview.com',
        imageUrl: 'https://img.example/chart.png',
        data: expect.objectContaining({
          link: 'https://www.tradingview.com/symbols/NASDAQ-NVDA/',
          imageUrl: 'https://img.example/chart.png',
        }),
      }),
      false,
    );
  });

  it('says a poll was asked, and lists its options', async () => {
    notifications.query.mockResolvedValue([{ id: 'n-1' }]);
    service.onPostCreated({
      id: 'p-1',
      authorId: 'author',
      title: 'Which bank?',
      pollOptions: ['HDFC', 'SBI'],
    });
    await flush();

    expect(pushService.sendToFollowersOf).toHaveBeenCalledWith(
      'author',
      expect.objectContaining({
        title: 'rahul asked a poll',
        body: 'Which bank?\nHDFC · SBI',
      }),
      // Only to devices that can show it.
      true,
    );
  });

  it('marks read by ids or post, and counts those as seen', async () => {
    await service.markRead('me', true, ['n-1'], ['p-1']);
    const [readCall, seenCall] = notifications.update.mock.calls;
    expect(readCall[0]).toEqual([
      expect.objectContaining({ recipientId: 'me', id: expect.anything() }),
      expect.objectContaining({ recipientId: 'me', postId: expect.anything() }),
    ]);
    expect(readCall[1]).toEqual({ readAt: expect.any(Date) });
    expect(seenCall[1]).toEqual({ seenAt: expect.any(Date) });
  });

  it('leaves poll alerts out for an app too old to show them', async () => {
    const hidesPolls = () =>
      listQb.andWhere.mock.calls.some(([sql]: [string]) =>
        sql.includes('poll_ends_at'),
      );
    const calls = (showPolls: boolean) => [
      () => service.list('me', 20, showPolls),
      () => service.unreadCount('me', showPolls),
      () => service.unseenCount('me', showPolls),
      () => service.markRead('me', showPolls),
    ];
    for (const showPolls of [true, false]) {
      for (const call of calls(showPolls)) {
        listQb.andWhere.mockClear();
        await call();
        expect(hidesPolls()).toBe(!showPolls);
      }
    }
  });

  it('remembers whether the app on a device can show polls', async () => {
    await service.registerDevice('me', 't', DevicePlatform.ANDROID, true);
    expect(deviceTokens.query).toHaveBeenCalledWith(
      expect.stringContaining('supports_polls = EXCLUDED.supports_polls'),
      ['t', 'me', 'android', true],
    );
  });

  it('opening the tab marks everything seen but nothing read', async () => {
    await service.markSeen('me');
    expect(notifications.update).toHaveBeenCalledTimes(1);
    expect(notifications.update).toHaveBeenCalledWith(
      expect.objectContaining({ recipientId: 'me' }),
      { seenAt: expect.any(Date) },
    );
  });

  it('lists at most NOTIFICATIONS_MAX_LIMIT rows from the last N days', async () => {
    configService.get.mockImplementation((key: string) => {
      if (key === 'NOTIFICATIONS_MAX_LIMIT') {
        return '50';
      }
      if (key === 'NOTIFICATIONS_MAX_AGE_DAYS') {
        return '5';
      }
      return undefined;
    });

    await service.list('me', 200, true);

    expect(listQb.andWhere).toHaveBeenCalledWith(
      expect.stringContaining('make_interval'),
      { maxAgeDays: 5 },
    );
    expect(listQb.take).toHaveBeenCalledWith(51);

    listQb.getMany.mockResolvedValue([]);
    await service.list(
      'me',
      50,
      true,
      Buffer.from('2026-01-01T00:00:00.000Z|n-old|50', 'utf8').toString(
        'base64url',
      ),
    );
    expect(listQb.take).toHaveBeenCalledTimes(1);
  });
});
