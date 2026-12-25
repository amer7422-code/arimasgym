import { Injectable } from "@nestjs/common";
import { AuditService } from "../audit/audit.service";
import type { StaffContext } from "../auth/staff-scope";
import { PrismaService } from "../prisma/prisma.service";
import type { ImportFitnessLibraryDto } from "./fitness.dto";
import type { ImportFitnessLibraryResponse } from "./fitness.response";
import { nameKey, readLibraryFile } from "./library-import";

// FIT-PLANS-02: fills the library from a CSV file, as the leads import works: the first call checks, the second saves.
@Injectable()
export class LibraryImportService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
  ) {}

  importLibrary(
    actor: StaffContext,
    dto: ImportFitnessLibraryDto,
  ): Promise<ImportFitnessLibraryResponse> {
    const { kind, dryRun } = dto;
    return this.prisma.$transaction(
      async (tx) => {
        // Two files at once are read one after the other, so the second sees the first one's names.
        await tx.$queryRaw`SELECT 1 AS "locked" FROM (SELECT pg_advisory_xact_lock(hashtextextended(${`fitness-import:${kind}`}, 0))) AS "fitness_import_lock"`;
        const names =
          kind === "MEAL"
            ? await tx.meal.findMany({ select: { name: true } })
            : await tx.exercise.findMany({ select: { name: true } });
        const file = readLibraryFile(
          kind,
          dto.csv,
          new Set(names.map((n) => nameKey(n.name))),
        );
        const summary = { rows: file.rows, alreadyThere: file.known };
        const { errors } = file;
        if (errors.length > 0 || dryRun)
          return {
            dryRun,
            ok: errors.length === 0,
            imported: 0,
            summary,
            errors,
          };
        const { count } =
          kind === "MEAL"
            ? await tx.meal.createMany({
                data: file.meals.map((m) => ({
                  ...m,
                  createdById: actor.userId,
                })),
              })
            : await tx.exercise.createMany({
                data: file.exercises.map((e) => ({
                  ...e,
                  createdById: actor.userId,
                })),
              });
        await this.audit.record(
          {
            action: "FITNESS_LIBRARY_IMPORTED",
            entity: kind === "MEAL" ? "meal" : "exercise",
            data: { kind, imported: count, ...summary },
          },
          tx,
        );
        return { dryRun, ok: true, imported: count, summary, errors };
      },
      { timeout: 60_000 },
    );
  }
}
