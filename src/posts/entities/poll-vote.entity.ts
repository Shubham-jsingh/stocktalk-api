import {
  CreateDateColumn,
  Entity,
  Column,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryColumn,
} from 'typeorm';
import { User } from '../../users/entities/user.entity';
import { PollOption } from './poll-option.entity';
import { Post } from './post.entity';

// The primary key is what limits everyone to one vote per poll.
@Entity('poll_votes')
export class PollVote {
  @PrimaryColumn({ name: 'post_id', type: 'uuid' })
  postId: string;

  @PrimaryColumn({ name: 'user_id' })
  userId: string;

  @Index()
  @Column({ name: 'option_id', type: 'uuid' })
  optionId: string;

  @ManyToOne(() => Post, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'post_id' })
  post: Post;

  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id' })
  user: User;

  @ManyToOne(() => PollOption, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'option_id' })
  option: PollOption;

  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;
}
