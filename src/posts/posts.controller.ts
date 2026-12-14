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
import { UpdatePostDto } from './dto/update-post.dto';
import { PostsService } from './posts.service';

@Controller('posts')
export class PostsController {
  constructor(private readonly postsService: PostsService) {}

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
