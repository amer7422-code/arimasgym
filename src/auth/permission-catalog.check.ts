import { Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import { KIOSK_ALLOWED, PERMISSION_LEVELS, PERMISSIONS } from '../common/permissions';
import { PrismaService } from '../prisma/prisma.service';

// The differences between the permission_catalog table and the code catalog, as readable lines.
export function catalogDifferences(rows: readonly { code: string; level: string; kioskAllowed: boolean }[]): string[] {
  const differences: string[] = [];
  const byCode = new Map(rows.map((row) => [row.code, row]));
  for (const code of PERMISSIONS) {
    const row = byCode.get(code);
    if (!row) { differences.push(`${code}: missing from permission_catalog`); continue; }
    if (row.level !== PERMISSION_LEVELS[code]) differences.push(`${code}: level ${row.level} in the database, ${PERMISSION_LEVELS[code]} in code`);
    if (row.kioskAllowed !== KIOSK_ALLOWED.includes(code)) differences.push(`${code}: kiosk_allowed differs`);
  }
  const known = new Set<string>(PERMISSIONS);
  for (const row of rows) if (!known.has(row.code)) differences.push(`${row.code}: in permission_catalog but not in code`);
  return differences;
}

// SEC-RBAC-01 §4.5: the database checks on role settings read permission_catalog, so it must match the code
// exactly. The server refuses to start on a difference; each PR that adds or removes a permission updates the
// table in its own migration.
@Injectable()
export class PermissionCatalogCheck implements OnApplicationBootstrap {
  constructor(private readonly prisma: PrismaService) {}

  async onApplicationBootstrap(): Promise<void> {
    const rows = await this.prisma.permissionCatalog.findMany({ select: { code: true, level: true, kioskAllowed: true } });
    const differences = catalogDifferences(rows);
    if (differences.length > 0) throw new Error(`permission_catalog does not match the code: ${differences.join('; ')}`);
  }
}
