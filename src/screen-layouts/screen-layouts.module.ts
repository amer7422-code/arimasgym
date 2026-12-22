import { Module } from '@nestjs/common';
import { ScreenLayoutsController } from './screen-layouts.controller';
import { ScreenLayoutsService } from './screen-layouts.service';

// UI-KIT-02: owns screen_layouts. Other services read it through loadScreenLayout() inside their transaction.
@Module({
  controllers: [ScreenLayoutsController],
  providers: [ScreenLayoutsService],
})
export class ScreenLayoutsModule {}
