import { Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import { assertOrganizationLevel, holdsAtOrganizationLevel, type StaffContext } from '../auth/staff-scope';
import { PrismaService } from '../prisma/prisma.service';
import type { UpdateScreenLayoutDto } from './screen-layouts.dto';
import { applyScreenLayout, isScreenKey, readScreenLayout, SCREEN_KEYS, SCREENS, type ScreenLayout } from './screen-layouts';

export interface ScreenLayoutResponse extends ScreenLayout {
  // Whether the reader may change this screen's layout (the screen's settings permission, organization-wide).
  canManage: boolean;
}

// UI-KIT-02: reads and saves the screen layouts. Every staff screen reads them to know what to show; a change needs
// the organization-level settings permission that already guards that screen's settings.
@Injectable()
export class ScreenLayoutsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async list(actor: StaffContext): Promise<ScreenLayoutResponse[]> {
    const rows = await this.prisma.screenLayout.findMany({ select: { screenKey: true, layout: true } });
    const stored = new Map(rows.map((row) => [row.screenKey, row.layout]));
    return SCREEN_KEYS.map((screen) => ({ ...readScreenLayout(screen, stored.get(screen)), canManage: holdsAtOrganizationLevel(actor, SCREENS[screen].manage) }));
  }

  async update(actor: StaffContext, screen: string, dto: UpdateScreenLayoutDto): Promise<ScreenLayoutResponse> {
    if (!isScreenKey(screen)) throw new NotFoundException('Unknown screen');
    assertOrganizationLevel(actor, SCREENS[screen].manage);
    return this.prisma.$transaction(async (tx) => {
      const row = await tx.screenLayout.findUnique({ where: { screenKey: screen }, select: { layout: true } });
      const before = readScreenLayout(screen, row?.layout);
      const after = applyScreenLayout(before, dto);
      const json = { fields: after.fields, buttons: after.buttons, columns: after.columns } as unknown as Prisma.InputJsonObject;
      await tx.screenLayout.upsert({
        where: { screenKey: screen },
        create: { screenKey: screen, layout: json, updatedById: actor.userId },
        update: { layout: json, updatedById: actor.userId },
      });
      const changed: Record<string, { from: string; to: string }> = {};
      for (const group of ['fields', 'buttons', 'columns'] as const) {
        for (const [key, value] of Object.entries(after[group])) {
          const from = before[group][key];
          if (from !== value) changed[`${group}.${key}`] = { from: String(from), to: String(value) };
        }
      }
      await this.audit.record({ action: 'SCREEN_LAYOUT_UPDATED', entity: 'screen_layouts', entityId: screen, data: { changed } }, tx);
      return { ...after, canManage: true };
    });
  }
}
