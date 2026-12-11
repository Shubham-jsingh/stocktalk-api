import { IsEnum } from 'class-validator';
import { PostReportStatus } from '../entities/post-report.entity';

export class UpdatePostReportDto {
  @IsEnum(PostReportStatus, {
    message: `status must be one of: ${Object.values(PostReportStatus).join(', ')}`,
  })
  status: PostReportStatus;
}
