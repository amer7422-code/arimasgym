import { Injectable } from '@nestjs/common';
import { randomUUID } from 'node:crypto';
import { WhatsappProvider } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';

// WA-009: this server instance's identity for the number leases (whatsapp_accounts.lease_owner). One instance
// holds a linked number at a time. The accounts service takes and renews the lease; the send queue and the
// provider callbacks check it, so an instance that lost a number (paused, cut off from the database, then back
// with its old connection still open) neither sends from it nor changes its status. The official Cloud API has
// no device connection and takes no lease.
@Injectable()
export class WhatsappLease {
  readonly instanceId = randomUUID();

  constructor(private readonly prisma: PrismaService) {}

  // Whether this instance holds a live lease on the number now (wall-clock time, not a simulated pass time).
  async holds(accountId: string): Promise<boolean> {
    const count = await this.prisma.whatsappAccount.count({
      where: { id: accountId, leaseOwner: this.instanceId, leaseExpiresAt: { gt: new Date() } },
    });
    return count === 1;
  }

  // The same check on a row already read.
  heldOn(account: { provider: WhatsappProvider; leaseOwner: string | null; leaseExpiresAt: Date | null }): boolean {
    if (account.provider !== WhatsappProvider.WEB_QR) return true;
    return account.leaseOwner === this.instanceId && account.leaseExpiresAt !== null && account.leaseExpiresAt > new Date();
  }
}
