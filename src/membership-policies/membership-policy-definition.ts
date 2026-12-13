import { BadRequestException } from '@nestjs/common';
import { MembershipPolicyKind, Prisma } from '@prisma/client';

type JsonRecord = Record<string, unknown>;

function isRecord(value: unknown): value is JsonRecord {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function assertKeys(value: JsonRecord, allowed: readonly string[], label: string): void {
  const unexpected = Object.keys(value).filter((key) => !allowed.includes(key));
  if (unexpected.length) throw new BadRequestException(`${label} contains unsupported fields: ${unexpected.join(', ')}`);
}

function requiredText(value: unknown, field: string, min: number, max: number): string {
  if (typeof value !== 'string' || value.trim().length < min || value.trim().length > max) {
    throw new BadRequestException(`${field} must be a string between ${min} and ${max} characters`);
  }
  return value.trim();
}

function optionalText(value: unknown, field: string, max: number): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== 'string' || value.trim().length > max) throw new BadRequestException(`${field} must be a string of at most ${max} characters`);
  return value.trim();
}

// Schema v1 is deliberately descriptive only. It stores draft text/clauses,
// never executable predicates, scripts, formulas or access instructions.
export function validateMembershipPolicyDefinition(
  kind: MembershipPolicyKind,
  input: unknown,
): Prisma.InputJsonObject {
  if (!isRecord(input)) throw new BadRequestException('definition must be a JSON object');
  assertKeys(input, ['title', 'summary', 'localizedContent', 'clauses', 'tags'], 'definition');

  const result: JsonRecord = { title: requiredText(input.title, 'definition.title', 2, 160) };
  const summary = optionalText(input.summary, 'definition.summary', 1000);
  if (summary !== undefined) result.summary = summary;

  if (input.localizedContent !== undefined) {
    if (!isRecord(input.localizedContent)) throw new BadRequestException('definition.localizedContent must be an object');
    assertKeys(input.localizedContent, ['ar', 'en'], 'definition.localizedContent');
    const localized: JsonRecord = {};
    for (const language of ['ar', 'en'] as const) {
      const value = optionalText(input.localizedContent[language], `definition.localizedContent.${language}`, 10_000);
      if (value !== undefined) localized[language] = value;
    }
    if (Object.keys(localized).length === 0) throw new BadRequestException('definition.localizedContent needs ar or en text');
    result.localizedContent = localized as Prisma.InputJsonObject;
  }

  if (input.clauses !== undefined) {
    if (kind !== MembershipPolicyKind.TERMS_AND_CONDITIONS) {
      throw new BadRequestException('definition.clauses is supported only for TERMS_AND_CONDITIONS policies');
    }
    if (!Array.isArray(input.clauses) || input.clauses.length > 100) {
      throw new BadRequestException('definition.clauses must be an array with at most 100 entries');
    }
    const seen = new Set<string>();
    result.clauses = input.clauses.map((item, index) => {
      if (!isRecord(item)) throw new BadRequestException(`definition.clauses[${index}] must be an object`);
      assertKeys(item, ['key', 'title', 'body', 'requiredAcknowledgement'], `definition.clauses[${index}]`);
      const key = requiredText(item.key, `definition.clauses[${index}].key`, 2, 64);
      if (!/^[A-Za-z0-9._-]+$/.test(key) || seen.has(key)) throw new BadRequestException('Clause keys must be unique and use letters, numbers, dot, underscore or hyphen');
      seen.add(key);
      const clause: JsonRecord = {
        key,
        title: requiredText(item.title, `definition.clauses[${index}].title`, 2, 160),
        body: requiredText(item.body, `definition.clauses[${index}].body`, 1, 5000),
      };
      if (item.requiredAcknowledgement !== undefined) {
        if (typeof item.requiredAcknowledgement !== 'boolean') throw new BadRequestException('requiredAcknowledgement must be boolean');
        clause.requiredAcknowledgement = item.requiredAcknowledgement;
      }
      return clause as Prisma.InputJsonObject;
    }) as Prisma.InputJsonArray;
  }

  if (input.tags !== undefined) {
    if (!Array.isArray(input.tags) || input.tags.length > 20) throw new BadRequestException('definition.tags must contain at most 20 strings');
    const tags = input.tags.map((tag) => requiredText(tag, 'definition.tags[]', 1, 40));
    if (new Set(tags).size !== tags.length) throw new BadRequestException('definition.tags must be unique');
    result.tags = tags;
  }

  return result as Prisma.InputJsonObject;
}
