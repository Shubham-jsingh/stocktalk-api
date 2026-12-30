import { Module } from '@nestjs/common';
import { AdsController } from './ads.controller';
import { AdsService } from './ads.service';
import { XConversionsService } from './x-conversions.service';

@Module({
  controllers: [AdsController],
  providers: [AdsService, XConversionsService],
})
export class AdsModule {}
