import { CamerasController } from './cameras.controller';
import {
  Global,
  Module,
  Controller,
  Get,
  Patch,
  Body,
  Req,
  Header,
} from '@nestjs/common';
import type { AuthRequest } from '../access/access.types';
import { PreferencesService } from './preferences.service';
@Controller('settings')
class PreferencesController {
  constructor(private readonly preferences: PreferencesService) {}
  @Get() @Header('Cache-Control', 'no-store') get(@Req() request: AuthRequest) {
    return this.preferences.get(request.user);
  }
  @Patch() update(@Req() request: AuthRequest, @Body() body: unknown) {
    return this.preferences.update(request.user, body);
  }
}
@Global()
@Module({
  controllers: [PreferencesController, CamerasController],
  providers: [PreferencesService],
  exports: [PreferencesService],
})
export class PreferencesModule {}
