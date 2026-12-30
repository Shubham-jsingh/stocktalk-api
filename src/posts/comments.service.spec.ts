import { expectPublicOnly, fullUser } from '../../test/full-user';
import { CommentsService } from './comments.service';

// Keep firebase-admin (ESM deps) out of the unit test.
jest.mock('../notifications/notifications.service', () => ({ NotificationsService: class {} }));

describe('CommentsService authors', () => {
  const comments = {
    findAndCount: jest.fn(),
    find: jest.fn(),
    save: jest.fn(async (row) => ({ id: 'c1', ...row })),
    create: jest.fn((row) => row),
    findOneOrFail: jest.fn(),
  };
  const posts = {
    findOne: jest.fn().mockResolvedValue({ id: 'p1', authorId: 'owner' }),
    increment: jest.fn(),
  };
  const manager = {
    getRepository: (entity: { name: string }) =>
      entity.name === 'Comment' ? comments : posts,
  };

  const service = new CommentsService(
    comments as never,
    posts as never,
    { existsBy: jest.fn().mockResolvedValue(true) } as never,
    {
      resolveIds: jest.fn().mockResolvedValue([]),
      replaceCommentMentions: jest.fn(),
      attachToComments: jest.fn(),
    } as never,
    { transaction: (run: (m: unknown) => unknown) => run(manager) } as never,
    { onCommentCreated: jest.fn() } as never,
    {
      assertCanSeeAuthor: jest.fn(),
      hiddenAuthorIds: jest.fn().mockResolvedValue([]),
    } as never,
  );

  it('hides private fields of comment and reply authors', async () => {
    comments.findAndCount.mockResolvedValue([
      [{ id: 'c1', parentId: null, author: fullUser('a') }],
      1,
    ]);
    comments.find.mockResolvedValue([
      { id: 'c2', parentId: 'c1', author: fullUser('b') },
    ]);

    const page = await service.listForPost('p1', 'viewer', {
      page: 1,
      limit: 10,
    });

    expectPublicOnly(page.items[0].comment.author, 'a');
    expectPublicOnly(page.items[0].replies[0].author, 'b');
  });

  it('hides private fields on a created comment', async () => {
    comments.findOneOrFail.mockResolvedValue({
      id: 'c1',
      author: fullUser('a'),
    });

    const created = await service.create('p1', 'a', { body: 'hi' });

    expectPublicOnly(created.author, 'a');
  });
});
