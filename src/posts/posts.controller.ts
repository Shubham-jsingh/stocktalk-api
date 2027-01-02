import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post as HttpPost,
  Query,
} from '@nestjs/common';
import { GetUser } from '../auth/decorators/get-user.decorator';
import type { AuthUser } from '../auth/interfaces/auth-user';
import { SupportsPolls } from '../common/client-features';
import { CreatePostDto } from './dto/create-post.dto';
import { FeedQueryDto } from './dto/feed-query.dto';
import { VotePollDto } from './dto/poll.dto';
import { UpdatePostDto } from './dto/update-post.dto';
import { pollAsText, PollsService } from './polls.service';
import { PostsService } from './posts.service';

@Controller('posts')
export class PostsController {
  constructor(
    private readonly postsService: PostsService,
    private readonly pollsService: PollsService,
  ) {}

  @HttpPost()
  create(@GetUser() auth: AuthUser, @Body() dto: CreatePostDto) {
    return this.postsService.create(auth.uid, dto);
  }

  @Get()
  feed(
    @GetUser() auth: AuthUser,
    @SupportsPolls() showPolls: boolean,
    @Query() query: FeedQueryDto,
  ) {
    return this.postsService.feed(auth.uid, query, showPolls);
  }

  @HttpPost(':id/views')
  incrementView(
    @GetUser() auth: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    return this.postsService.incrementView(id, auth.uid);
  }

  @HttpPost(':id/poll/vote')
  vote(
    @GetUser() auth: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: VotePollDto,
  ) {
    return this.pollsService.vote(id, auth.uid, dto.optionId);
  }

  @Get(':id')
  async findOne(
    @GetUser() auth: AuthUser,
    @SupportsPolls() showPolls: boolean,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const post = await this.postsService.findOne(id, auth.uid);
    return showPolls ? post : pollAsText(post);
  }

  @Patch(':id')
  update(
    @GetUser() auth: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdatePostDto,
  ) {
    return this.postsService.update(id, auth.uid, dto);
  }
}
