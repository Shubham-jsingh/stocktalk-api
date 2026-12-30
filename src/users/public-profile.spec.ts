import { DeletionStatus } from './entities/user.entity';
import { toPublicUser } from './public-profile';
import { expectPublicOnly, fullUser } from '../../test/full-user';
import { UsersService } from './users.service';

describe('who can see private user fields', () => {
  const users = { findOne: jest.fn(), find: jest.fn(), save: jest.fn() };
  const blocks = { areBlocked: jest.fn(), hiddenAuthorIds: jest.fn() };
  const service = new UsersService(users as never, blocks as never);

  beforeEach(() => {
    jest.clearAllMocks();
    users.save.mockImplementation(async (row) => row);
    blocks.areBlocked.mockResolvedValue(false);
    blocks.hiddenAuthorIds.mockResolvedValue([]);
  });

  it('leaves out a column that is not listed as public', () => {
    const row = { ...fullUser('a'), phone: '123' };
    expect(toPublicUser(row)).not.toHaveProperty('phone');
  });

  it('GET /users/:id hides them from another user', async () => {
    users.findOne.mockResolvedValue(fullUser('a'));

    const profile = await service.findOne('a', 'viewer');

    expectPublicOnly(profile, 'a');
    expect(profile).toMatchObject({ bio: 'bio', blocked: false });
  });

  it('GET /users/:id returns your own full data, minus the password', async () => {
    users.findOne.mockResolvedValue(fullUser('a'));

    const profile = await service.findOne('a', 'a');

    expect(profile).toMatchObject({
      email: 'a@example.com',
      deletionStatus: DeletionStatus.PENDING_DELETION,
      scheduledDeletionDate: new Date('2026-12-31T00:00:00.000Z'),
      blocked: false,
    });
    expect(profile).not.toHaveProperty('password');
  });

  it('GET /users/search hides them and keeps the blocked preview', async () => {
    users.find.mockResolvedValue([fullUser('a'), fullUser('b')]);
    blocks.hiddenAuthorIds.mockResolvedValue(['b']);

    const [visible, blocked] = await service.searchUsers('name', 'viewer');

    expectPublicOnly(visible, 'a');
    expect(visible.blocked).toBe(false);
    expect(blocked).toEqual({
      id: 'b',
      username: 'name_b',
      fullName: 'Full Name',
      profilePhotoUrl: 'https://cdn.example.com/p.png',
      blocked: true,
    });
  });

  it('PATCH /users/me still returns the email', async () => {
    users.findOne.mockResolvedValue(fullUser('a'));

    const updated = await service.update('a', 'a', { bio: 'new' });

    expect(updated).toMatchObject({ email: 'a@example.com', bio: 'new' });
    expect(updated).not.toHaveProperty('password');
  });

  it('GET /auth/me still gets the email from the auth guard lookup', async () => {
    users.findOne.mockResolvedValue(fullUser('a'));

    const me = await service.upsertFromFirebase({
      uid: 'a',
      email: 'a@example.com',
    });

    expect(me).toMatchObject({
      email: 'a@example.com',
      deletionStatus: DeletionStatus.PENDING_DELETION,
    });
  });
});
