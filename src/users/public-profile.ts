import { DeletionStatus, User } from './entities/user.entity';
import type { SafeUser } from './users.service';

export type BlockedUserPreview = {
  id: string;
  username: string;
  fullName: string | null;
  profilePhotoUrl: string | null;
  blocked: true;
};

/** What other users may see. Email and the deletion fields are only for the user themself. */
export type PublicUser = Pick<
  User,
  | 'id'
  | 'username'
  | 'fullName'
  | 'investingStyle'
  | 'bio'
  | 'youtubeLink'
  | 'instagramLink'
  | 'websiteLink'
  | 'twitterLink'
  | 'profilePhotoUrl'
  | 'followerCount'
  | 'createdAt'
  | 'updatedAt'
>;

export type VisibleUserProfile = (SafeUser | PublicUser) & { blocked: false };

export type UserProfileResponse = VisibleUserProfile | BlockedUserPreview;

// Lists the fields to keep, so a column added to User later stays private by default.
export function toPublicUser(user: User): PublicUser {
  return {
    id: user.id,
    username: user.username,
    fullName: user.fullName,
    investingStyle: user.investingStyle,
    bio: user.bio,
    youtubeLink: user.youtubeLink,
    instagramLink: user.instagramLink,
    websiteLink: user.websiteLink,
    twitterLink: user.twitterLink,
    profilePhotoUrl: user.profilePhotoUrl,
    followerCount: user.followerCount,
    createdAt: user.createdAt,
    updatedAt: user.updatedAt,
  };
}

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
