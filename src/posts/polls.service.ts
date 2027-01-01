import {
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, Repository } from 'typeorm';
import { BlocksService } from '../blocks/blocks.service';
import { CreatePollDto, pollHours } from './dto/poll.dto';
import { PollOption } from './entities/poll-option.entity';
import { PollVote } from './entities/poll-vote.entity';
import { Post } from './entities/post.entity';

const HOUR_MS = 60 * 60 * 1000;

export interface PollView {
  endsAt: Date;
  ended: boolean;
  totalVotes: number;
  /** The option the viewer voted for. */
  myOptionId: string | null;
  /** voteCount is null until the viewer has voted, wrote the poll, or it has ended. */
  options: { id: string; text: string; voteCount: number | null }[];
}

export function pollEndsAt(poll: CreatePollDto): Date {
  return new Date(Date.now() + pollHours(poll) * HOUR_MS);
}

/**
 * The post as an app too old for polls should get it, when someone opens a link
 * to one: the options as text, and no poll. Lists leave polls out instead.
 */
export function pollAsText(post: Post): Post {
  if (!post.poll) {
    return post;
  }
  const lines = [
    ...(post.body.trim() ? [post.body, ''] : []),
    ...post.poll.options.map((option) => `• ${option.text}`),
    '',
    post.poll.ended
      ? '📊 This poll has ended. Update Nabz to see the results.'
      : '📊 This is a poll. Update Nabz to vote.',
  ];
  return { ...post, body: lines.join('\n'), poll: null };
}

@Injectable()
export class PollsService {
  constructor(
    @InjectRepository(Post)
    private readonly postsRepository: Repository<Post>,
    @InjectRepository(PollOption)
    private readonly pollOptions: Repository<PollOption>,
    @InjectRepository(PollVote)
    private readonly pollVotes: Repository<PollVote>,
    private readonly dataSource: DataSource,
    private readonly blocksService: BlocksService,
  ) {}

  async createOptions(
    postId: string,
    poll: CreatePollDto,
    manager: EntityManager,
  ): Promise<void> {
    await manager
      .getRepository(PollOption)
      .insert(
        poll.options.map((text, position) => ({ postId, position, text })),
      );
  }

  /** Sets `poll` on every post: null when the post has none. */
  async attachToPosts(posts: Post[], viewerId: string): Promise<void> {
    const postIds = posts.filter((post) => post.pollEndsAt).map((p) => p.id);
    const [options, votes] = postIds.length
      ? await Promise.all([
          this.pollOptions.find({
            where: { postId: In(postIds) },
            order: { position: 'ASC' },
          }),
          this.pollVotes.find({
            where: { postId: In(postIds), userId: viewerId },
          }),
        ])
      : [[], []];
    for (const post of posts) {
      post.poll = post.pollEndsAt
        ? toPollView(
            post.pollEndsAt,
            options.filter((option) => option.postId === post.id),
            votes.find((vote) => vote.postId === post.id)?.optionId ?? null,
            post.authorId === viewerId,
          )
        : null;
      // Clients read poll.endsAt.
      delete post.pollEndsAt;
    }
  }

  /** One final vote each. Repeating the same vote is fine, so the app can safely retry. */
  async vote(
    postId: string,
    userId: string,
    optionId: string,
  ): Promise<PollView> {
    const post = await this.postsRepository.findOne({
      where: { id: postId },
      select: { id: true, authorId: true, pollEndsAt: true },
    });
    if (!post) {
      throw new NotFoundException(`Post ${postId} not found`);
    }
    await this.blocksService.assertCanSeeAuthor(
      userId,
      post.authorId,
      `Post ${postId} not found`,
    );
    const endsAt = post.pollEndsAt;
    if (
      !endsAt ||
      !(await this.pollOptions.existsBy({ id: optionId, postId }))
    ) {
      throw new NotFoundException('Poll option not found');
    }

    const existing = await this.pollVotes.findOneBy({ postId, userId });
    if (!existing) {
      if (endsAt.getTime() <= Date.now()) {
        throw new ConflictException('This poll has ended');
      }
      await this.dataSource.transaction(async (manager) => {
        // The primary key settles two taps that arrive at the same moment.
        const inserted: unknown[] = await manager.query(
          `INSERT INTO poll_votes (post_id, user_id, option_id)
           VALUES ($1, $2, $3)
           ON CONFLICT DO NOTHING
           RETURNING option_id`,
          [postId, userId, optionId],
        );
        if (inserted.length) {
          await manager
            .getRepository(PollOption)
            .increment({ id: optionId }, 'voteCount', 1);
        }
      });
    }

    const saved =
      existing ?? (await this.pollVotes.findOneByOrFail({ postId, userId }));
    if (saved.optionId !== optionId) {
      throw new ConflictException('You have already voted in this poll');
    }
    const options = await this.pollOptions.find({
      where: { postId },
      order: { position: 'ASC' },
    });
    return toPollView(endsAt, options, optionId, false);
  }
}

function toPollView(
  endsAt: Date,
  options: PollOption[],
  myOptionId: string | null,
  isAuthor: boolean,
): PollView {
  const ended = endsAt.getTime() <= Date.now();
  const showCounts = ended || isAuthor || myOptionId !== null;
  return {
    endsAt,
    ended,
    totalVotes: options.reduce((sum, option) => sum + option.voteCount, 0),
    myOptionId,
    options: options.map(({ id, text, voteCount }) => ({
      id,
      text,
      voteCount: showCounts ? voteCount : null,
    })),
  };
}
