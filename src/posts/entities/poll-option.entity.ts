import {
  Column,
  Entity,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  Unique,
} from 'typeorm';
import { Post } from './post.entity';

// The post's title is the question; Post.pollEndsAt marks a post as a poll.
@Entity('poll_options')
@Unique(['postId', 'position'])
export class PollOption {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @ManyToOne(() => Post, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'post_id' })
  post: Post;

  @Column({ name: 'post_id', type: 'uuid' })
  postId: string;

  @Column({ type: 'smallint' })
  position: number;

  @Column({ type: 'varchar', length: 40 })
  text: string;

  // Kept in step with poll_votes, so feeds never count votes.
  @Column({ name: 'vote_count', type: 'int', default: 0 })
  voteCount: number;
}
