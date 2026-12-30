import {
  Injectable,
  ForbiddenException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { Database } from '../../database/database.js';
import type { Identity } from './firebase.js';

@Injectable()
export class Accounts {
  constructor(private readonly db: Database) {}

  async resolve(
    { uid, projectId, email, displayName, avatarUrl }: Identity,
    provision = false,
  ) {
    const client = this.db.client;
    if (!client) throw new ServiceUnavailableException();
    const where = { projectId_uid: { projectId, uid } };
    const select = {
      user: {
        select: {
          id: true,
          email: true,
          displayName: true,
          avatarUrl: true,
          status: true,
        },
      },
    };
    const lookup = () => client.firebaseIdentity.findUnique({ where, select });
    try {
      let row = await lookup();
      if (!row && !provision) throw new ForbiddenException();
      if (!row) {
        // Nested creation is atomic. A concurrent loser rolls back its user too.
        try {
          row = await client.firebaseIdentity.create({
            data: {
              uid,
              projectId,
              user: { create: { email, displayName, avatarUrl } },
            },
            select,
          });
        } catch (error) {
          if ((error as { code?: string }).code !== 'P2002') throw error;
          row = await lookup();
        }
      }
      if (!row) throw new ServiceUnavailableException();
      const { status, ...profile } = row.user;
      if (status !== 'ACTIVE') throw new ForbiddenException();
      return profile;
    } catch (error) {
      if (error instanceof ForbiddenException) throw error;
      throw new ServiceUnavailableException();
    }
  }
}
