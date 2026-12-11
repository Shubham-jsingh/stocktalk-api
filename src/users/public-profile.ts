import { DeletionStatus, User } from './entities/user.entity';
import type { SafeUser } from './users.service';

export type BlockedUserPreview = {
  id: string;
  username: string;
  fullName: string | null;
  profilePhotoUrl: string | null;
  blocked: true;
};

export type VisibleUserProfile = SafeUser & { blocked: false };

export type UserProfileResponse = VisibleUserProfile | BlockedUserPreview;

export function toBlockedPreview(user: User): BlockedUserPreview {
  return {
    id: user.id,
    username: user.username,
    fullName: user.fullName,
    profilePhotoUrl: user.profilePhotoUrl,
    blocked: true,
  };
}

export function isActiveUser(user: User): boolean {
  return user.deletionStatus !== DeletionStatus.DELETED;
}
