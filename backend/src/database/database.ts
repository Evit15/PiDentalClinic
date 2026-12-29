import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';
import type { OnApplicationShutdown } from '@nestjs/common';

export class Database implements OnApplicationShutdown {
  readonly client?: PrismaClient;

  constructor(url?: string) {
    if (url) {
      this.client = new PrismaClient({
        adapter: new PrismaPg({
          connectionString: url,
          max: 5,
          connectionTimeoutMillis: 5000,
        }),
      });
    }
  }

  async check() {
    if (!this.client) throw new Error('Missing DATABASE_URL');
    await this.client.$queryRaw`SELECT 1`;
  }

  async onApplicationShutdown() {
    await this.client?.$disconnect();
  }
}
