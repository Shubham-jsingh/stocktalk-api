import {
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, In, IsNull, Not, Repository } from 'typeorm';
import { BlocksService } from '../blocks/blocks.service';
import { NotificationsService } from '../notifications/notifications.service';
import { User } from '../users/entities/user.entity';
import { toPublicUser } from '../users/public-profile';
import { CreateCommentDto } from './dto/create-comment.dto';
import { PaginationQueryDto } from './dto/pagination-query.dto';
import { Comment } from './entities/comment.entity';
import { Post } from './entities/post.entity';
import { MentionsService } from './mentions.service';
import { Paginated } from '../common/types/paginated';

export interface CommentWithReplies {
  comment: Comment;
  replies: Comment[];
}

@Injectable()
export class CommentsService {
  constructor(
    @InjectRepository(Comment)
    private readonly commentsRepository: Repository<Comment>,
    @InjectRepository(Post)
    private readonly postsRepository: Repository<Post>,
    @InjectRepository(User)
    private readonly usersRepository: Repository<User>,
    private readonly mentionsService: MentionsService,
    private readonly dataSource: DataSource,
    private readonly notificationsService: NotificationsService,
    private readonly blocksService: BlocksService,
  ) {}

  async create(postId: string, authorId: string, dto: CreateCommentDto): Promise<Comment> {
    const post = await this.postsRepository.findOne({
      where: { id: postId },
      select: { id: true, authorId: true },
    });
    if (!post) {
      throw new NotFoundException(`Post ${postId} not found`);
    }
    await this.blocksService.assertCanSeeAuthor(
      authorId,
      post.authorId,
      `Post ${postId} not found`,
    );
    await this.ensureUser(authorId);

    // A reply must point at a top-level comment on the same post; we never
    // allow replying to a reply (max depth = 1).
    if (dto.parentCommentId) {
      const parent = await this.commentsRepository.findOne({
        where: { id: dto.parentCommentId },
      });
      if (!parent || parent.postId !== postId) {
        throw new NotFoundException(
          `Parent comment ${dto.parentCommentId} not found on this post`,
        );
      }
      if (parent.parentId !== null) {
        throw new BadRequestException(
          'Replies are only allowed one level deep (cannot reply to a reply)',
        );
      }
      await this.blocksService.assertCanSeeAuthor(
        authorId,
        parent.authorId,
        `Parent comment ${dto.parentCommentId} not found on this post`,
      );
    }

    const mentionedUserIds = await this.mentionsService.resolveIds(
      authorId,
      dto.mentionedUserIds,
    );

    const created = await this.dataSource.transaction(async (manager) => {
      const comments = manager.getRepository(Comment);
      const saved = await comments.save(
        comments.create({
          postId,
          authorId,
          body: dto.body,
          parentId: dto.parentCommentId ?? null,
        }),
      );

      await this.mentionsService.replaceCommentMentions(
        saved.id,
        mentionedUserIds,
        manager,
      );

      // Maintain denormalized counters.
      if (dto.parentCommentId) {
        await comments.increment(
          { id: dto.parentCommentId },
          'replyCount',
          1,
        );
      }
      await manager.getRepository(Post).increment(
        { id: postId },
        'commentCount',
        1,
      );

      const created = await comments.findOneOrFail({
        where: { id: saved.id },
        relations: { author: true },
      });
      return created;
    });
    this.stripAuthor(created);
    await this.mentionsService.attachToComments([created]);

    // After commit, so the alert never points at a rolled-back comment.
    this.notificationsService.onCommentCreated(created);
    return created;
  }

  // Returns top-level comments (paginated) for a post, each with its replies.
  async listForPost(
    postId: string,
    viewerId: string,
    pagination: PaginationQueryDto,
  ): Promise<Paginated<CommentWithReplies>> {
    const post = await this.postsRepository.findOne({
      where: { id: postId },
      select: { id: true, authorId: true },
    });
    if (!post) {
      throw new NotFoundException(`Post ${postId} not found`);
    }
    await this.blocksService.assertCanSeeAuthor(
      viewerId,
      post.authorId,
      `Post ${postId} not found`,
    );
    const { page, limit } = pagination;
    const hiddenIds = await this.blocksService.hiddenAuthorIds(viewerId);
    const authorFilter = hiddenIds.length
      ? { authorId: Not(In(hiddenIds)) }
      : {};

    const [topLevel, total] = await this.commentsRepository.findAndCount({
      where: { postId, parentId: IsNull(), ...authorFilter },
      relations: { author: true },
      order: { createdAt: 'ASC' },
      skip: (page - 1) * limit,
      take: limit,
    });

    const parentIds = topLevel.map((c) => c.id);
    const replies = parentIds.length
      ? await this.commentsRepository.find({
          where: { parentId: In(parentIds), ...authorFilter },
          relations: { author: true },
          order: { createdAt: 'ASC' },
        })
      : [];

    const allComments = [...topLevel, ...replies];
    allComments.forEach((comment) => this.stripAuthor(comment));
    await this.mentionsService.attachToComments(allComments);

    const items: CommentWithReplies[] = topLevel.map((comment) => ({
      comment,
      replies: replies.filter((reply) => reply.parentId === comment.id),
    }));

    return {
      items,
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    };
  }

  private stripAuthor(comment: Comment): Comment {
    if (comment.author) {
      comment.author = toPublicUser(comment.author) as User;
    }
    return comment;
  }

  private async ensureUser(userId: string): Promise<void> {
    const exists = await this.usersRepository.existsBy({ id: userId });
    if (!exists) {
      throw new NotFoundException(`User ${userId} not found`);
    }
  }
}
