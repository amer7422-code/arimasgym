import { BadRequestException } from "@nestjs/common";
import type { Prisma } from "@prisma/client";
import { loadScreenLayout } from "../screen-layouts/screen-layouts";

// FOLLOW-UP-01: what the club requires of a recorded contact (Settings > Customise calls and follow-up). Nothing is required
// until the owner says so.

export async function assertContactFields(
  tx: Prisma.TransactionClient,
  contact: { result?: string | null; note?: string | null },
): Promise<void> {
  const { fields } = await loadScreenLayout(tx, "followUp");
  if (fields.result === "REQUIRED" && !contact.result)
    throw new BadRequestException("Choose what came of the contact");
  if (fields.note === "REQUIRED" && !contact.note?.trim())
    throw new BadRequestException("Write a note about the contact");
}
