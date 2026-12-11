import {
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Post,
} from '@nestjs/common';
import { GetUser } from '../auth/decorators/get-user.decorator';
import type { AuthUser } from '../auth/interfaces/auth-user';
import { BlocksService } from './blocks.service';

@Controller('blocks')
export class BlocksController {
  constructor(private readonly blocksService: BlocksService) {}

  @Get()
  list(@GetUser() auth: AuthUser) {
    return this.blocksService.listBlockedUsers(auth.uid);
  }

  @Post('users/:targetUserId')
  block(
    @GetUser() auth: AuthUser,
    @Param('targetUserId') targetUserId: string,
  ) {
    return this.blocksService.block(auth.uid, targetUserId);
  }

  @Delete('users/:targetUserId')
  @HttpCode(HttpStatus.NO_CONTENT)
  unblock(
    @GetUser() auth: AuthUser,
    @Param('targetUserId') targetUserId: string,
  ) {
    return this.blocksService.unblock(auth.uid, targetUserId);
  }
}
