import {
  Body,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { GetUser } from '../auth/decorators/get-user.decorator';
import { AdminGuard } from '../auth/guards/admin.guard';
import type { AuthUser } from '../auth/interfaces/auth-user';
import { CreatePostReportDto } from './dto/create-post-report.dto';
import { ListPostReportsQueryDto } from './dto/list-post-reports-query.dto';
import { UpdatePostReportDto } from './dto/update-post-report.dto';
import { PostReportsService } from './post-reports.service';

@Controller()
export class PostReportsController {
  constructor(private readonly postReports: PostReportsService) {}

  @Post('posts/:postId/reports')
  create(
    @GetUser() auth: AuthUser,
    @Param('postId', ParseUUIDPipe) postId: string,
    @Body() dto: CreatePostReportDto,
  ) {
    return this.postReports.create(auth.uid, postId, dto);
  }

  @UseGuards(AdminGuard)
  @Get('admin/post-reports')
  list(@Query() query: ListPostReportsQueryDto) {
    return this.postReports.listForAdmin(query);
  }

  @UseGuards(AdminGuard)
  @Patch('admin/post-reports/:id')
  update(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdatePostReportDto,
  ) {
    return this.postReports.updateStatus(id, dto);
  }
}
