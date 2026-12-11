import { Module } from '@nestjs/common';
import { FirebaseModule } from '../firebase/firebase.module';
import { UsersModule } from '../users/users.module';
import { AuthController } from './auth.controller';
import { AdminGuard } from './guards/admin.guard';
import { FirebaseAuthGuard } from './guards/firebase-auth.guard';

@Module({
  imports: [FirebaseModule, UsersModule],
  controllers: [AuthController],
  providers: [FirebaseAuthGuard, AdminGuard],
  exports: [FirebaseModule, UsersModule, FirebaseAuthGuard, AdminGuard],
})
export class AuthModule {}
