import {
  Body,
  Controller,
  INestApplication,
  Post,
  UploadedFile,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types';
import { AllExceptionsFilter } from '../src/common/filters/all-exceptions.filter';
import { imageUploadOptions } from '../src/common/storage/image-upload.options';

// AllExceptionsFilter on errors raised before a controller runs (body parser,
// Multer). Uses a tiny controller and no database.

@Controller('probe')
class ProbeController {
  @Post('json')
  json(@Body() body: unknown) {
    return { ok: body !== undefined };
  }

  @Post('file')
  @UseInterceptors(FileInterceptor('file', imageUploadOptions))
  file(@UploadedFile() file: Express.Multer.File | undefined) {
    return { ok: file !== undefined };
  }
}

describe('Error responses (AllExceptionsFilter)', () => {
  let app: INestApplication<App>;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [ProbeController],
    }).compile();
    app = moduleRef.createNestApplication();
    app.useGlobalFilters(new AllExceptionsFilter());
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  const http = () => request(app.getHttpServer());
  const errorShape = {
    status_code: expect.any(Number) as number,
    timestamp: expect.any(String) as string,
  };

  it('400 (not 413) for an image over 5 MB', async () => {
    const res = await http()
      .post('/probe/file')
      .attach('file', Buffer.alloc(5 * 1024 * 1024 + 1, 0xff), {
        filename: 'big.jpg',
        contentType: 'image/jpeg',
      })
      .expect(400);
    expect(res.body).toMatchObject({
      ...errorShape,
      status_code: 400,
      message: 'Each image must be 5 MB or smaller',
    });
  });

  it('400 (not 500) for a JSON body over the parser limit', async () => {
    const res = await http()
      .post('/probe/json')
      .set('Content-Type', 'application/json')
      .send(JSON.stringify({ text: 'x'.repeat(200_000) }))
      .expect(400);
    expect(res.body).toMatchObject({
      ...errorShape,
      status_code: 400,
      message: 'Request body is too large',
    });
  });

  it('400 for malformed JSON', async () => {
    const res = await http()
      .post('/probe/json')
      .set('Content-Type', 'application/json')
      .send('{bad')
      .expect(400);
    expect(res.body).toMatchObject({ ...errorShape, status_code: 400 });
  });

  it('accepts an image within the limit', async () => {
    await http()
      .post('/probe/file')
      .attach('file', Buffer.from([0xff, 0xd8, 0xff, 0xe0]), {
        filename: 'small.jpg',
        contentType: 'image/jpeg',
      })
      .expect(201, { ok: true });
  });
});
