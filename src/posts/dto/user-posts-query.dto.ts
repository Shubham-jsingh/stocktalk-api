import { Type } from 'class-transformer';
import { IsEnum, IsInt, IsOptional, IsString, Max, Min } from 'class-validator';
import { FeedOrder } from './feed-query.dto';

export class UserPostsQueryDto {
  @IsOptional()
  @IsEnum(FeedOrder, {
    message: 'order must be asc or desc',
  })
  order: FeedOrder = FeedOrder.DESC;

  @IsOptional()
  @IsString()
  cursor?: string;

  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(1000)
  limit: number = 10;
}
