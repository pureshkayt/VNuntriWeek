import { Global, Module } from '@nestjs/common';

import { PRISMA_TOKEN, PrismaService } from './prisma.service.js';

@Global()
@Module({
  providers: [PrismaService, { provide: PRISMA_TOKEN, useExisting: PrismaService }],
  exports: [PrismaService, PRISMA_TOKEN],
})
export class PrismaModule {}
