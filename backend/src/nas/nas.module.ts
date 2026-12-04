import { Module } from '@nestjs/common';
import { NasConfigService } from './nas-config.service';
import { NasController } from './nas.controller';
import { NasService } from './nas.service';

@Module({
  controllers: [NasController],
  providers: [NasConfigService, NasService],
})
export class NasModule {}
