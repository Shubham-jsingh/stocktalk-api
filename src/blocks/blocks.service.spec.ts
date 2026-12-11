import { BadRequestException, NotFoundException } from '@nestjs/common';
import { BlocksService } from './blocks.service';

describe('BlocksService', () => {
  const blocks = {
    findOne: jest.fn(),
    find: jest.fn(),
    exists: jest.fn(),
    save: jest.fn(),
    create: jest.fn((row) => row),
    delete: jest.fn(),
  };
  const users = { findOne: jest.fn() };
  const userFollows = { delete: jest.fn(), query: jest.fn() };
  const notifications = {
    createQueryBuilder: jest.fn(),
  };

  const deleteQb = {
    delete: jest.fn(),
    where: jest.fn(),
    execute: jest.fn(),
  };
  deleteQb.delete.mockReturnValue(deleteQb);
  deleteQb.where.mockReturnValue(deleteQb);

  const service = new BlocksService(
    blocks as never,
    users as never,
    userFollows as never,
    notifications as never,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    users.findOne.mockResolvedValue({ id: 'u', deletionStatus: 'ACTIVE' });
    notifications.createQueryBuilder.mockReturnValue(deleteQb);
    userFollows.delete.mockResolvedValue({ affected: 0 });
  });

  it('rejects blocking yourself', async () => {
    await expect(service.block('u1', 'u1')).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('rejects blocking a missing user', async () => {
    users.findOne.mockResolvedValueOnce({ id: 'u1' }).mockResolvedValueOnce(null);
    await expect(service.block('u1', 'missing')).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });

  it('is idempotent and unfollows both ways on a new block', async () => {
    blocks.findOne.mockResolvedValue(null);
    blocks.save.mockImplementation(async (row) => row);
    userFollows.delete
      .mockResolvedValueOnce({ affected: 1 })
      .mockResolvedValueOnce({ affected: 0 });

    await service.block('u1', 'u2');

    expect(userFollows.delete).toHaveBeenCalledWith({
      followerId: 'u1',
      followeeId: 'u2',
    });
    expect(userFollows.delete).toHaveBeenCalledWith({
      followerId: 'u2',
      followeeId: 'u1',
    });
    expect(userFollows.query).toHaveBeenCalledTimes(1);
    expect(deleteQb.execute).toHaveBeenCalled();
  });

  it('treats either direction as blocked', async () => {
    blocks.exists.mockResolvedValue(true);
    await expect(service.areBlocked('u1', 'u2')).resolves.toBe(true);
  });

  it('collects hidden author ids from both directions', async () => {
    blocks.find.mockResolvedValue([
      { blockerId: 'me', blockedId: 'them' },
      { blockerId: 'other', blockedId: 'me' },
    ]);
    const ids = await service.hiddenAuthorIds('me');
    expect(ids.sort()).toEqual(['other', 'them']);
  });
});
