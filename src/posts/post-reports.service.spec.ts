import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { expectPublicOnly, fullUser } from '../../test/full-user';
import { PostReportReason, PostReportStatus } from './entities/post-report.entity';
import { PostReportsService } from './post-reports.service';

describe('PostReportsService', () => {
  const reports = {
    existsBy: jest.fn(),
    save: jest.fn(),
    create: jest.fn((row) => row),
    findOneOrFail: jest.fn(),
    findOne: jest.fn(),
    findAndCount: jest.fn(),
  };
  const posts = { findOne: jest.fn() };
  const users = { existsBy: jest.fn() };

  const service = new PostReportsService(
    reports as never,
    posts as never,
    users as never,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    users.existsBy.mockResolvedValue(true);
  });

  it('rejects reporting your own post', async () => {
    posts.findOne.mockResolvedValue({ id: 'p1', authorId: 'me' });
    await expect(
      service.create('me', 'p1', {
        reason: PostReportReason.SPAM,
        message: 'spam',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects a missing post', async () => {
    posts.findOne.mockResolvedValue(null);
    await expect(
      service.create('me', 'p1', {
        reason: PostReportReason.SPAM,
        message: 'spam',
      }),
    ).rejects.toBeInstanceOf(NotFoundException);
  });

  it('rejects a duplicate report', async () => {
    posts.findOne.mockResolvedValue({ id: 'p1', authorId: 'them' });
    reports.existsBy.mockResolvedValue(true);
    await expect(
      service.create('me', 'p1', {
        reason: PostReportReason.SPAM,
        message: 'spam',
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('hides private reporter fields from admins', async () => {
    reports.findAndCount.mockResolvedValue([
      [{ id: 'r1', reporter: fullUser('a') }],
      1,
    ]);
    reports.findOne.mockResolvedValue({ id: 'r1', reporter: fullUser('a') });
    reports.save.mockImplementation(async (row) => row);

    const page = await service.listForAdmin({ page: 1, limit: 10 });
    const updated = await service.updateStatus('r1', {
      status: PostReportStatus.REVIEWED,
    });

    expectPublicOnly(page.items[0].reporter, 'a');
    expectPublicOnly(updated.reporter, 'a');
  });

  it('stores a pending report', async () => {
    posts.findOne.mockResolvedValue({ id: 'p1', authorId: 'them' });
    reports.existsBy.mockResolvedValue(false);
    reports.save.mockImplementation(async (row) => ({ id: 'r1', ...row }));
    reports.findOneOrFail.mockResolvedValue({
      id: 'r1',
      status: PostReportStatus.PENDING,
      reporter: { password: 'x' },
    });

    const saved = await service.create('me', 'p1', {
      reason: PostReportReason.HARASSMENT,
      message: '  abusive  ',
    });
    expect(reports.save).toHaveBeenCalledWith(
      expect.objectContaining({
        reporterId: 'me',
        postId: 'p1',
        reason: PostReportReason.HARASSMENT,
        message: 'abusive',
        status: PostReportStatus.PENDING,
      }),
    );
    expect(saved.status).toBe(PostReportStatus.PENDING);
  });
});
