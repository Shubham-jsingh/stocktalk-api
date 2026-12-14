import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
} from 'typeorm';
import { User } from '../../users/entities/user.entity';

// Which of the followee's posts alert the follower.
export enum NotificationLevel {
  ALL = 'all',
  NONE = 'none',
}

@Entity('user_follows')
@Index(['followeeId'])
export class UserFollow {
  @PrimaryColumn({ name: 'follower_id' })
  followerId: string;

  @PrimaryColumn({ name: 'followee_id' })
  followeeId: string;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'follower_id' })
  follower: User;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'followee_id' })
  followee: User;

  @Column({
    name: 'notification_level',
    type: 'enum',
    enum: NotificationLevel,
    default: NotificationLevel.ALL,
  })
  notificationLevel: NotificationLevel;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;
}
