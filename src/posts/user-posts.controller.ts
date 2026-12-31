import { Controller, Get, Param, Query } from '@nestjs/common';
import { GetUser } from '../auth/decorators/get-user.decorator';
import type { AuthUser } from '../auth/interfaces/auth-user';
import { SupportsPolls } from '../common/client-features';
import { UserPostsQueryDto } from './dto/user-posts-query.dto';
import { PostsService } from './posts.service';

@Controller('users')
export class UserPostsController {
  constructor(private readonly postsService: PostsService) {}

  @Get(':id/posts')
  listByAuthor(
    @GetUser() auth: AuthUser,
    @SupportsPolls() showPolls: boolean,
    @Param('id') id: string,
    @Query() query: UserPostsQueryDto,
  ) {
    return this.postsService.listByAuthor(id, auth.uid, query, showPolls);
  }
}
