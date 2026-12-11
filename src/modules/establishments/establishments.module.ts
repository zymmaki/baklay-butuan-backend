import { Module } from '@nestjs/common';
import {
  EstablishmentsController,
  MyEstablishmentsController,
} from './establishments.controller';
import { EstablishmentsService } from './establishments.service';

@Module({
  controllers: [EstablishmentsController, MyEstablishmentsController],
  providers: [EstablishmentsService],
})
export class EstablishmentsModule {}
