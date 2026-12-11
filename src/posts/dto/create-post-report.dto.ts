import { IsEnum, IsString, MaxLength, MinLength } from 'class-validator';
import { PostReportReason } from '../entities/post-report.entity';

export class CreatePostReportDto {
  @IsEnum(PostReportReason, {
    message: `reason must be one of: ${Object.values(PostReportReason).join(', ')}`,
  })
  reason: PostReportReason;

  @IsString()
  @MinLength(1)
  @MaxLength(2000)
  message: string;
}
