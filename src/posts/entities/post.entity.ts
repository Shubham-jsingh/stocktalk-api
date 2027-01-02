import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
  UpdateDateColumn,
} from 'typeorm';
import { Sector } from '../../stocks/entities/sector.entity';
import { Stock } from '../../stocks/entities/stock.entity';
import { User } from '../../users/entities/user.entity';
import { MentionUser } from '../mention-user';
import type { PollView } from '../polls.service';

@Entity('posts')
@Index(['createdAt', 'id'])
@Index(['authorId', 'createdAt', 'id'])
export class Post {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column()
  title: string;

  @Column({ type: 'text' })
  body: string;

  @Column({ name: 'image_url', type: 'varchar', nullable: true })
  imageUrl: string | null;

  // Arbitrary related links (e.g. articles, charts). Stored as a JSON array.
  @Column({ type: 'jsonb', default: () => "'[]'" })
  links: string[];

  // Author of the post. Indexed for the "following users" feed.
  @Index()
  @ManyToOne(() => User, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'author_id' })
  author: User;

  @Column({ name: 'author_id' })
  authorId: string;

  // Optional sector this post belongs to. Indexed for the "following sectors" feed.
  @Index()
  @ManyToOne(() => Sector, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'sector_id' })
  sector: Sector | null;

  @Column({ name: 'sector_id', type: 'uuid', nullable: true })
  sectorId: string | null;

  @Index()
  @ManyToOne(() => Stock, { onDelete: 'SET NULL', nullable: true })
  @JoinColumn({ name: 'stock_id' })
  stock: Stock | null;

  @Column({ name: 'stock_id', type: 'uuid', nullable: true })
  stockId: string | null;

  // Denormalized counters kept in sync on each reaction/comment change so that
  // feeds and "how many likes" reads are O(1) and don't need aggregate queries.
  @Column({ name: 'like_count', type: 'int', default: 0 })
  likeCount: number;

  @Column({ name: 'dislike_count', type: 'int', default: 0 })
  dislikeCount: number;

  @Column({ name: 'comment_count', type: 'int', default: 0 })
  commentCount: number;

  @Column({ name: 'view_count', type: 'int', default: 0 })
  viewCount: number;

  // Set when the post is a poll. Its options are in poll_options.
  @Column({ name: 'poll_ends_at', type: 'timestamptz', nullable: true })
  pollEndsAt?: Date | null;

  @Index()
  @CreateDateColumn({ name: 'created_at' })
  createdAt: Date;

  // Also changes on every like and comment, so it can't tell when a post was edited.
  @UpdateDateColumn({ name: 'updated_at' })
  updatedAt: Date;

  // When the author last edited the post. Null when it never was.
  @Column({ name: 'edited_at', type: 'timestamptz', nullable: true })
  editedAt: Date | null;

  // Loaded by MentionsService; not a database column.
  mentions?: MentionUser[];

  // Loaded by PollsService for one viewer; not a database column.
  poll?: PollView | null;

  // Only set for the author, while the post can still be edited; not a database column.
  editableUntil?: Date;
}
