import { Global, Module } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { DatabaseService } from './database.service';
import { AccessService } from './access.service';
import { AccessGuard } from './access.guard';
import { AuthController, UsersController } from './access.controller';
@Global()
@Module({
  controllers: [AuthController, UsersController],
  providers: [
    DatabaseService,
    AccessService,
    { provide: APP_GUARD, useClass: AccessGuard },
  ],
  exports: [DatabaseService, AccessService],
})
export class AccessModule {}
