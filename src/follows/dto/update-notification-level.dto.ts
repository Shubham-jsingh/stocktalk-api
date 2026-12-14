import { IsEnum } from 'class-validator';
import { NotificationLevel } from '../entities/user-follow.entity';

export class UpdateNotificationLevelDto {
  @IsEnum(NotificationLevel, {
    message: `level must be one of: ${Object.values(NotificationLevel).join(', ')}`,
  })
  level: NotificationLevel;
}
