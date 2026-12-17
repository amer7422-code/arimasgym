import { BadRequestException, ConflictException, Injectable } from '@nestjs/common';
import type { ClubBranding } from '@prisma/client';
import { AuditService } from '../audit/audit.service';
import type { StaffContext } from '../auth/staff-scope';
import { PrismaService } from '../prisma/prisma.service';
import { ACCENT_MODES, type BrandingResponse, type ClubAccentMode, type UpdateBrandingDto } from './branding.dto';

const BRANDING_ID = 1;

// Settings: the club's name, logo, two colours and the colour style every staff member sees.
// One row for the whole organization, so every device shows the same identity.
@Injectable()
export class BrandingService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  async get(): Promise<BrandingResponse> {
    return brandingResponse(await this.prisma.clubBranding.findUnique({ where: { id: BRANDING_ID } }));
  }

  async update(staff: StaffContext, dto: UpdateBrandingDto): Promise<BrandingResponse> {
    const primaryColor = dto.primaryColor ?? null;
    const secondaryColor = dto.secondaryColor ?? null;
    if ((primaryColor === null) !== (secondaryColor === null)) throw new BadRequestException('primaryColor and secondaryColor are set together');
    const accentMode = dto.accentMode ?? null;
    if (accentMode === 'club' && primaryColor === null) throw new BadRequestException('the club colour style needs the two club colours');
    const data = {
      clubName: primaryColor === null ? null : (dto.clubName ?? null),
      logo: primaryColor === null ? null : (dto.logo ?? null),
      primaryColor,
      secondaryColor,
      accentMode,
      updatedById: staff.userId,
    };
    return this.prisma.$transaction(async (tx) => {
      // Lock the row (when it exists) so two saves cannot both pass the check below.
      await tx.$queryRaw`SELECT id FROM club_branding WHERE id = ${BRANDING_ID} FOR UPDATE`;
      const before = await tx.clubBranding.findUnique({ where: { id: BRANDING_ID } });
      if (dto.expectedUpdatedAt !== undefined) {
        const current = before?.updatedAt.toISOString() ?? null;
        const expected = dto.expectedUpdatedAt === null ? null : new Date(dto.expectedUpdatedAt).toISOString();
        if (current !== expected) throw new ConflictException('the club branding was changed elsewhere; reload it before saving');
      }
      const row = await tx.clubBranding.upsert({ where: { id: BRANDING_ID }, create: { id: BRANDING_ID, ...data }, update: data });
      // The audit row names what changed; it does not copy the logo image.
      const changed = (['clubName', 'logo', 'primaryColor', 'secondaryColor', 'accentMode'] as const).filter((field) => (before?.[field] ?? null) !== row[field]);
      await this.audit.record(
        {
          action: 'CLUB_BRANDING_UPDATED',
          entity: 'club_branding',
          entityId: String(BRANDING_ID),
          actorUserId: staff.userId,
          actorRoles: staff.roles,
          branchId: null,
          data: { changed, accentMode: row.accentMode, primaryColor: row.primaryColor, secondaryColor: row.secondaryColor },
        },
        tx,
      );
      return brandingResponse(row);
    });
  }
}

export function brandingResponse(row: ClubBranding | null): BrandingResponse {
  const identity = row?.primaryColor && row.secondaryColor
    ? { name: row.clubName ?? '', logo: row.logo ?? null, primary: row.primaryColor, secondary: row.secondaryColor }
    : null;
  const accentMode = ACCENT_MODES.find((mode) => mode === row?.accentMode) ?? null;
  return {
    identity,
    accentMode: accentMode === 'club' && !identity ? null : (accentMode as ClubAccentMode | null),
    updatedAt: row?.updatedAt.toISOString() ?? null,
  };
}
