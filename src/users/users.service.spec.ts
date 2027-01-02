import { ConflictException, ValidationPipe } from '@nestjs/common';
import { QueryFailedError } from 'typeorm';
import { UpdateUsernameDto } from './dto/update-username.dto';
import { DeletionStatus, User } from './entities/user.entity';
import { UsersService } from './users.service';

describe('UsersService', () => {
  const repo = {
    findOne: jest.fn(),
    findOneByOrFail: jest.fn(),
    existsBy: jest.fn(),
    update: jest.fn(),
    save: jest.fn((row) => Promise.resolve(row)),
  };
  const service = new UsersService(repo as never, {} as never);

  const user = (over: Partial<User> = {}): User =>
    ({
      id: 'uid-1',
      username: 'joe',
      email: 'joe@example.com',
      password: 'hash',
      fullName: 'Joe',
      profilePhotoUrl: 'https://example.com/joe.jpg',
      deletionStatus: DeletionStatus.ACTIVE,
      ...over,
    }) as User;

  beforeEach(() => jest.clearAllMocks());

  describe('updateUsername', () => {
    it('sets a free username and returns the user without the password', async () => {
      repo.findOne.mockResolvedValue(user());
      repo.existsBy.mockResolvedValue(false);
      repo.update.mockResolvedValue({ affected: 1 });
      repo.findOneByOrFail.mockResolvedValue(user({ username: 'trader_joe' }));

      const saved = await service.updateUsername('uid-1', 'trader_joe');

      expect(repo.update).toHaveBeenCalledWith(
        { id: 'uid-1' },
        { username: 'trader_joe' },
      );
      expect(saved.username).toBe('trader_joe');
      expect(saved).not.toHaveProperty('password');
    });

    it('rejects a username someone else has', async () => {
      repo.findOne.mockResolvedValue(user());
      repo.existsBy.mockResolvedValue(true);

      await expect(
        service.updateUsername('uid-1', 'taken'),
      ).rejects.toBeInstanceOf(ConflictException);
      expect(repo.update).not.toHaveBeenCalled();
    });

    it('accepts the current username', async () => {
      repo.findOne.mockResolvedValue(user());

      expect((await service.updateUsername('uid-1', 'joe')).username).toBe(
        'joe',
      );
      expect(repo.existsBy).not.toHaveBeenCalled();
      expect(repo.update).not.toHaveBeenCalled();
    });

    it('answers 409 when the username is taken between the check and the save', async () => {
      repo.findOne.mockResolvedValue(user());
      repo.existsBy.mockResolvedValue(false);
      repo.update.mockRejectedValue(
        new QueryFailedError('UPDATE', [], { code: '23505' } as never),
      );

      await expect(
        service.updateUsername('uid-1', 'trader_joe'),
      ).rejects.toBeInstanceOf(ConflictException);
    });

    it('passes other database errors on', async () => {
      const failure = new QueryFailedError('UPDATE', [], {
        code: '08006',
      } as never);
      repo.findOne.mockResolvedValue(user());
      repo.existsBy.mockResolvedValue(false);
      repo.update.mockRejectedValue(failure);

      await expect(service.updateUsername('uid-1', 'trader_joe')).rejects.toBe(
        failure,
      );
    });
  });

  describe('UpdateUsernameDto', () => {
    const pipe = new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
    });
    const validate = (username: unknown) =>
      pipe.transform(
        { username },
        { type: 'body', metatype: UpdateUsernameDto },
      );

    it.each(['joe', 'Trader_Joe_99', 'a'.repeat(20)])(
      'accepts %s',
      async (name) => {
        await expect(validate(name)).resolves.toMatchObject({ username: name });
      },
    );

    it.each(['ab', 'a'.repeat(21), 'trader joe', 'joe!', '', undefined, 123])(
      'rejects %s',
      async (name) => {
        await expect(validate(name)).rejects.toThrow('Bad Request');
      },
    );
  });

  describe('upsertFromFirebase', () => {
    const token = { uid: 'uid-1', email: 'joe@example.com', fullName: 'Joe G' };

    it('does not write an unchanged user back', async () => {
      repo.findOne.mockResolvedValue(user());

      const result = await service.upsertFromFirebase(token);

      expect(repo.save).not.toHaveBeenCalled();
      expect(result.fullName).toBe('Joe');
      expect(result).not.toHaveProperty('password');
    });

    it('still fills in a missing name', async () => {
      repo.findOne.mockResolvedValue(user({ fullName: null }));

      expect((await service.upsertFromFirebase(token)).fullName).toBe('Joe G');
      expect(repo.save).toHaveBeenCalledTimes(1);
    });
  });
});
