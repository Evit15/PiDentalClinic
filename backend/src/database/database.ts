import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';
import type { OnApplicationShutdown } from '@nestjs/common';

export class Database implements OnApplicationShutdown {
  private readonly client?: PrismaClient;
  private pending?: Promise<void>;
  private closing?: Promise<void>;

  constructor(url?: string) {
    if (!url) return;
    // Prisma owns one lazy pool per Nest application, including its disposal.
    const connection = new URL(url);
    if (connection.searchParams.get('sslmode') === 'require') {
      connection.searchParams.set('sslmode', 'verify-full');
    }
    const adapter = new PrismaPg({
      connectionString: connection.toString(),
      enableChannelBinding: true,
      max: 5,
      connectionTimeoutMillis: 5000,
      idleTimeoutMillis: 30000,
      query_timeout: 5000,
    });
    this.client = new PrismaClient({ adapter });
  }

  check(): Promise<void> {
    if (!this.client || this.closing) {
      return Promise.reject(new Error('Database unavailable'));
    }
    // Share concurrent probes, but never cache a previous success or failure.
    return (this.pending ??= this.probe(this.client).finally(() => {
      this.pending = undefined;
    }));
  }

  private async probe(client: PrismaClient) {
    try {
      const rows = await client.$queryRaw<
        { ready: number }[]
      >`SELECT 1 AS ready`;
      if (rows[0]?.ready === 1) return;
    } catch {
      // Driver errors may include connection information.
    }
    throw new Error('Database unavailable');
  }

  onApplicationShutdown() {
    return (this.closing ??= this.disconnect());
  }

  private async disconnect() {
    await this.pending?.catch(() => undefined);
    await this.client?.$disconnect();
  }
}
