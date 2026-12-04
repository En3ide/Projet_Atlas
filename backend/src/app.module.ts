import { PreferencesModule } from './preferences/preferences.module';
import { AccessModule } from './access/access.module';
import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { DevicesModule } from './devices/devices.module';
import { NetworkModule } from './network/network.module';
import { TerminalModule } from './terminal/terminal.module';
import { MetricsModule } from './metrics/metrics.module';
import { NasModule } from './nas/nas.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    AccessModule,
    PreferencesModule,
    DevicesModule,
    NetworkModule,
    TerminalModule,
    MetricsModule,
    NasModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule {}
