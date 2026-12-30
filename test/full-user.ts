import { DeletionStatus, User } from '../src/users/entities/user.entity';

/** Fields no other user may see. */
export const PRIVATE_USER_FIELDS = [
  'password',
  'email',
  'deletionStatus',
  'deletionRequestedAt',
  'scheduledDeletionDate',
];

/** A user row with every private field filled in, for tests. */
export function fullUser(id: string): User {
  return {
    id,
    username: `name_${id}`,
    email: `${id}@example.com`,
    password: 'hash',
    fullName: 'Full Name',
    investingStyle: null,
    bio: 'bio',
    youtubeLink: null,
    instagramLink: null,
    websiteLink: null,
    twitterLink: null,
    profilePhotoUrl: 'https://cdn.example.com/p.png',
    followerCount: 3,
    deletionStatus: DeletionStatus.PENDING_DELETION,
    deletionRequestedAt: new Date('2026-12-01T00:00:00.000Z'),
    scheduledDeletionDate: new Date('2026-12-31T00:00:00.000Z'),
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-12-01T00:00:00.000Z'),
  };
}

export function expectPublicOnly(user: object, id: string): void {
  expect(user).toMatchObject({ id, username: `name_${id}`, followerCount: 3 });
  for (const field of PRIVATE_USER_FIELDS) {
    expect(user).not.toHaveProperty(field);
  }
}
