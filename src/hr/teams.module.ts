import { Module } from '@nestjs/common';
import { StaffTeamsController } from './teams.controller';
import { StaffTeamsService } from './teams.service';

@Module({
  controllers: [StaffTeamsController],
  providers: [StaffTeamsService],
  exports: [StaffTeamsService],
})
export class StaffTeamsModule {}
