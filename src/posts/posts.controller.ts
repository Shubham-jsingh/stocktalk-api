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
import { CreatePostDto } from './dto/create-post.dto';
import { FeedQueryDto } from './dto/feed-query.dto';
import { VotePollDto } from './dto/poll.dto';
import { UpdatePostDto } from './dto/update-post.dto';
import { PollsService } from './polls.service';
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
  feed(@GetUser() auth: AuthUser, @Query() query: FeedQueryDto) {
    return this.postsService.feed(auth.uid, query);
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
  findOne(@GetUser() auth: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.postsService.findOne(id, auth.uid);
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
