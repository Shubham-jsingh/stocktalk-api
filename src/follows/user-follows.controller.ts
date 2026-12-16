import { Controller, Get, Param, Query } from '@nestjs/common';
import { GetUser } from '../auth/decorators/get-user.decorator';
import type { AuthUser } from '../auth/interfaces/auth-user';
import { FollowListQueryDto } from './dto/follow-list-query.dto';
import { FollowsService } from './follows.service';

@Controller('users')
export class UserFollowsController {
  constructor(private readonly followsService: FollowsService) {}

  @Get(':id/followers')
  followers(
    @GetUser() auth: AuthUser,
    @Param('id') id: string,
    @Query() query: FollowListQueryDto,
  ) {
    return this.followsService.listFollowers(id, auth.uid, query);
  }

  @Get(':id/following')
  following(
    @GetUser() auth: AuthUser,
    @Param('id') id: string,
    @Query() query: FollowListQueryDto,
  ) {
    return this.followsService.listFollowing(id, auth.uid, query);
  }

  @Get(':id/watchlist')
  watchlist(@GetUser() auth: AuthUser, @Param('id') id: string) {
    return this.followsService.listWatchlist(id, auth.uid);
  }
}
