import 'reflect-metadata';
import { ConflictException, NotFoundException } from '@nestjs/common';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { CreatePostDto } from './dto/create-post.dto';
import { Post } from './entities/post.entity';
import { pollAsText, pollEndsAt, PollsService } from './polls.service';

const HOUR = 60 * 60 * 1000;

describe('PollsService', () => {
  const posts = { findOne: jest.fn() };
  const options = { find: jest.fn(), existsBy: jest.fn() };
  const votes = {
    find: jest.fn(),
    findOneBy: jest.fn(),
    findOneByOrFail: jest.fn(),
  };
  const manager = {
    query: jest.fn(),
    getRepository: jest.fn(),
  };
  const increment = jest.fn();
  const dataSource = {
    transaction: jest.fn((run: (m: unknown) => unknown) => run(manager)),
  };
  const blocksService = { assertCanSeeAuthor: jest.fn() };
  const service = new PollsService(
    posts as never,
    options as never,
    votes as never,
    dataSource as never,
    blocksService as never,
  );

  const rows = [
    { id: 'o1', postId: 'p1', position: 0, text: 'SBI', voteCount: 3 },
    { id: 'o2', postId: 'p1', position: 1, text: 'HDFC', voteCount: 1 },
  ];
  const pollPost = (endsInMs = HOUR) =>
    ({
      id: 'p1',
      authorId: 'author',
      pollEndsAt: new Date(Date.now() + endsInMs),
    }) as Post;

  beforeEach(() => {
    jest.resetAllMocks();
    dataSource.transaction.mockImplementation((run) => run(manager));
    manager.getRepository.mockReturnValue({ increment });
    manager.query.mockResolvedValue([{ option_id: 'o1' }]);
    options.find.mockResolvedValue(rows);
    options.existsBy.mockResolvedValue(true);
    votes.find.mockResolvedValue([]);
    votes.findOneBy.mockResolvedValue(null);
    votes.findOneByOrFail.mockResolvedValue({ optionId: 'o1' });
    posts.findOne.mockResolvedValue(pollPost());
  });

  const counts = (post: Post) => post.poll!.options.map((o) => o.voteCount);

  it('turns a poll into text for an app too old to show it', async () => {
    const live = { ...pollPost(), body: '' } as Post;
    const ended = { ...pollPost(-HOUR), body: 'My view' } as Post;
    await service.attachToPosts([live, ended], 'viewer');

    const text = pollAsText(live);
    expect(text.poll).toBeNull();
    expect(text.body).toBe(
      '• SBI\n• HDFC\n\n📊 This is a poll. Update Nabz to vote.',
    );
    expect(pollAsText(ended).body).toBe(
      'My view\n\n• SBI\n• HDFC\n\n📊 This poll has ended. Update Nabz to see the results.',
    );
    expect(live.body).toBe('');

    const plain = { id: 'p2', body: 'Hello', poll: null } as Post;
    expect(pollAsText(plain)).toBe(plain);
  });

  it('hides counts, but not the total, until the viewer votes', async () => {
    const post = pollPost();
    await service.attachToPosts([post], 'viewer');
    expect(counts(post)).toEqual([null, null]);
    expect(post.poll).toMatchObject({
      totalVotes: 4,
      ended: false,
      myOptionId: null,
    });
    expect(post).not.toHaveProperty('pollEndsAt');
  });

  it('shows counts to voters, the author, and everyone once it has ended', async () => {
    const mine = pollPost();
    const ended = pollPost(-HOUR);
    const voted = pollPost();
    await service.attachToPosts([mine], 'author');
    await service.attachToPosts([ended], 'viewer');
    votes.find.mockResolvedValue([{ postId: 'p1', optionId: 'o2' }]);
    await service.attachToPosts([voted], 'viewer');
    for (const post of [mine, ended, voted])
      expect(counts(post)).toEqual([3, 1]);
    expect(ended.poll!.ended).toBe(true);
    expect(voted.poll!.myOptionId).toBe('o2');
  });

  it('runs no poll queries for posts without one', async () => {
    const post = { id: 'p2', pollEndsAt: null } as Post;
    await service.attachToPosts([post], 'viewer');
    expect(post.poll).toBeNull();
    expect(options.find).not.toHaveBeenCalled();
  });

  it('counts a first vote once and returns the results', async () => {
    const poll = await service.vote('p1', 'viewer', 'o1');
    expect(increment).toHaveBeenCalledTimes(1);
    expect(increment).toHaveBeenCalledWith({ id: 'o1' }, 'voteCount', 1);
    expect(poll.myOptionId).toBe('o1');
    expect(poll.options[0].voteCount).toBe(3);
  });

  it('accepts a repeat of the same vote without counting it again', async () => {
    votes.findOneBy.mockResolvedValue({ optionId: 'o1' });
    await service.vote('p1', 'viewer', 'o1');
    expect(manager.query).not.toHaveBeenCalled();
    expect(increment).not.toHaveBeenCalled();
  });

  it('does not count the slower of two simultaneous taps', async () => {
    manager.query.mockResolvedValue([]);
    await service.vote('p1', 'viewer', 'o1');
    expect(increment).not.toHaveBeenCalled();
    await expect(service.vote('p1', 'viewer', 'o2')).rejects.toThrow(
      ConflictException,
    );
  });

  it('lets the author vote in their own poll', async () => {
    const poll = await service.vote('p1', 'author', 'o1');
    expect(increment).toHaveBeenCalledTimes(1);
    expect(poll.myOptionId).toBe('o1');
  });

  it('refuses changed votes, ended polls and unknown options', async () => {
    votes.findOneBy.mockResolvedValueOnce({ optionId: 'o2' });
    await expect(service.vote('p1', 'viewer', 'o1')).rejects.toThrow(
      ConflictException,
    );
    posts.findOne.mockResolvedValueOnce(pollPost(-HOUR));
    await expect(service.vote('p1', 'viewer', 'o1')).rejects.toThrow(
      'This poll has ended',
    );
    options.existsBy.mockResolvedValueOnce(false);
    await expect(service.vote('p1', 'viewer', 'x')).rejects.toThrow(
      NotFoundException,
    );
    posts.findOne.mockResolvedValueOnce({ ...pollPost(), pollEndsAt: null });
    await expect(service.vote('p1', 'viewer', 'o1')).rejects.toThrow(
      NotFoundException,
    );
    expect(manager.query).not.toHaveBeenCalled();
  });

  it('hides the poll from someone blocked by the author', async () => {
    blocksService.assertCanSeeAuthor.mockRejectedValue(new NotFoundException());
    await expect(service.vote('p1', 'viewer', 'o1')).rejects.toThrow(
      NotFoundException,
    );
    expect(manager.query).not.toHaveBeenCalled();
  });

  it.each([
    [['SBI', 'HDFC'], 1, true],
    [['a', 'b', 'c', 'd'], 7, true],
    [['only one'], 1, false],
    [['a', 'b', 'c', 'd', 'e'], 1, false],
    [['SBI', ' sbi '], 1, false],
    [['SBI', '   '], 1, false],
    [['SBI', 'x'.repeat(41)], 1, false],
    [['SBI', 5], 1, false],
    ['SBI', 1, false],
    [['SBI', 'HDFC'], 2, true],
    [['SBI', 'HDFC'], 8, false],
    [['SBI', 'HDFC'], 0, false],
    [['SBI', 'HDFC'], 1.5, false],
    [['SBI', 'HDFC'], '5', false],
  ])('validates options %j for %s days', (pollOptions, durationDays, ok) => {
    const dto = plainToInstance(CreatePostDto, {
      title: 'Which one?',
      poll: { options: pollOptions, durationDays },
    });
    expect(validateSync(dto).length === 0).toBe(ok);
  });

  it.each([
    [0, 1, true],
    [0, 23, true],
    [3, 5, true],
    [6, 23, true],
    [7, 0, true],
    [7, null, true],
    [0, 0, false],
    [0, undefined, false],
    [7, 1, false],
    [1, 24, false],
    [2, -1, false],
    [1, 1.5, false],
    [1, '5', false],
    [undefined, 5, false],
  ])('validates %s days and %s hours', (durationDays, durationHours, ok) => {
    const dto = plainToInstance(CreatePostDto, {
      title: 'Which one?',
      poll: { options: ['SBI', 'HDFC'], durationDays, durationHours },
    });
    expect(validateSync(dto).length === 0).toBe(ok);
  });

  it('ends after the chosen days and hours', () => {
    jest.useFakeTimers({ now: new Date('2027-01-01T08:00:00Z') });
    const ends = (durationDays: number, durationHours?: number) =>
      pollEndsAt({ options: [], durationDays, durationHours }).toISOString();
    expect(ends(1)).toBe('2027-01-02T08:00:00.000Z');
    expect(ends(0, 6)).toBe('2027-01-01T14:00:00.000Z');
    expect(ends(3, 5)).toBe('2027-01-04T13:00:00.000Z');
    jest.useRealTimers();
  });
});
