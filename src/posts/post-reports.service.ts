import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Paginated } from '../common/types/paginated';
import { User } from '../users/entities/user.entity';
import { toPublicUser } from '../users/public-profile';
import { CreatePostReportDto } from './dto/create-post-report.dto';
import { ListPostReportsQueryDto } from './dto/list-post-reports-query.dto';
import { UpdatePostReportDto } from './dto/update-post-report.dto';
import {
  PostReport,
  PostReportStatus,
} from './entities/post-report.entity';
import { Post } from './entities/post.entity';

@Injectable()
export class PostReportsService {
  constructor(
    @InjectRepository(PostReport)
    private readonly reports: Repository<PostReport>,
    @InjectRepository(Post)
    private readonly posts: Repository<Post>,
    @InjectRepository(User)
    private readonly users: Repository<User>,
  ) {}

  async create(
    reporterId: string,
    postId: string,
    dto: CreatePostReportDto,
  ): Promise<PostReport> {
    const reporterExists = await this.users.existsBy({ id: reporterId });
    if (!reporterExists) {
      throw new NotFoundException(`User ${reporterId} not found`);
    }

    const post = await this.posts.findOne({
      where: { id: postId },
      select: { id: true, authorId: true },
    });
    if (!post) {
      throw new NotFoundException(`Post ${postId} not found`);
    }
    if (post.authorId === reporterId) {
      throw new BadRequestException('You cannot report your own post');
    }

    const duplicate = await this.reports.existsBy({ reporterId, postId });
    if (duplicate) {
      throw new ConflictException('You have already reported this post');
    }

    const saved = await this.reports.save(
      this.reports.create({
        reporterId,
        postId,
        reason: dto.reason,
        message: dto.message.trim(),
        status: PostReportStatus.PENDING,
      }),
    );
    const created = await this.reports.findOneOrFail({
      where: { id: saved.id },
      relations: { reporter: true, post: true },
    });
    return this.stripSecrets(created);
  }

  async listForAdmin(
    query: ListPostReportsQueryDto,
  ): Promise<Paginated<PostReport>> {
    const { page, limit, status } = query;
    const [items, total] = await this.reports.findAndCount({
      where: status ? { status } : {},
      relations: { reporter: true, post: true },
      order: { createdAt: 'DESC' },
      skip: (page - 1) * limit,
      take: limit,
    });
    for (const item of items) {
      this.stripSecrets(item);
    }
    return {
      items,
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
    };
  }

  async updateStatus(
    id: string,
    dto: UpdatePostReportDto,
  ): Promise<PostReport> {
    const report = await this.reports.findOne({
      where: { id },
      relations: { reporter: true, post: true },
    });
    if (!report) {
      throw new NotFoundException(`Report ${id} not found`);
    }
    report.status = dto.status;
    const saved = await this.reports.save(report);
    this.stripSecrets(saved);
    return saved;
  }

  stripSecrets(report: PostReport): PostReport {
    if (report.reporter) {
      report.reporter = toPublicUser(report.reporter) as User;
    }
    if (report.post?.author) {
      report.post.author = toPublicUser(report.post.author) as User;
    }
    return report;
  }
}
