import { and, asc, eq, isNull } from "drizzle-orm";
import type {
  CreateSupplementInput,
  LogSupplementInput,
  SupplementData,
  SupplementNutrients,
  UpdateSupplementInput,
} from "../../shared/nutrition/schemas";
import type { SupplementDto, SupplementEntryDto } from "../../shared/nutrition/types";
import type { Db } from "../db";
import { type EntryRow, type SupplementRow, supplement } from "../db/schema";
import { deleteEntry, listEntries, logEntry, parseTime } from "./entries";
import { InvalidError, NotFoundError } from "./errors";

// Supplements: the user's list (what one dose contains) and the doses taken, which are entries of the
// `supplement` tracker and count in the day's nutrition (./nutrition.ts).

const toDto = (r: SupplementRow): SupplementDto => ({
  id: r.id,
  name: r.name,
  nutrients: r.nutrients as SupplementNutrients,
});

function toEntryDto(r: EntryRow): SupplementEntryDto {
  const d = r.data as SupplementData;
  return {
    id: r.id,
    supplementId: d.supplementId,
    name: d.name,
    takenAt: r.occurredAt,
    localDate: r.localDate,
    count: r.value ?? 1,
    nutrients: d.nutrients,
    source: r.source,
  };
}

/** The user's supplements, oldest first. */
export async function listSupplements(db: Db, userId: string): Promise<SupplementDto[]> {
  const rows = await db
    .select()
    .from(supplement)
    .where(and(eq(supplement.userId, userId), isNull(supplement.archivedAt)))
    .orderBy(asc(supplement.createdAt), asc(supplement.id));
  return rows.map(toDto);
}

async function find(db: Db, userId: string, id: string): Promise<SupplementRow> {
  const [row] = await db
    .select()
    .from(supplement)
    .where(and(eq(supplement.userId, userId), eq(supplement.id, id)));
  if (!row) throw new NotFoundError("supplement");
  return row;
}

/** Idempotent by id. */
export async function createSupplement(
  db: Db,
  userId: string,
  input: CreateSupplementInput,
): Promise<SupplementDto> {
  const now = Date.now();
  await db
    .insert(supplement)
    .values({ ...input, userId, createdAt: now, updatedAt: now })
    .onConflictDoNothing();
  return toDto(await find(db, userId, input.id));
}

/** Doses already taken keep the contents they were logged with. */
export async function updateSupplement(
  db: Db,
  userId: string,
  id: string,
  patch: UpdateSupplementInput,
): Promise<SupplementDto> {
  await db
    .update(supplement)
    .set({ ...patch, updatedAt: Date.now() })
    .where(and(eq(supplement.userId, userId), eq(supplement.id, id)));
  return toDto(await find(db, userId, id));
}

/** Takes it off the list; the doses taken stay. Idempotent. */
export async function archiveSupplement(db: Db, userId: string, id: string): Promise<boolean> {
  const rows = await db
    .update(supplement)
    .set({ archivedAt: Date.now(), updatedAt: Date.now() })
    .where(and(eq(supplement.userId, userId), eq(supplement.id, id), isNull(supplement.archivedAt)))
    .returning({ id: supplement.id });
  return rows.length > 0;
}

export async function listSupplementEntries(
  db: Db,
  userId: string,
  range: { from: string; to: string },
): Promise<SupplementEntryDto[]> {
  return (await listEntries(db, userId, "supplement", range)).map(toEntryDto);
}

/** One from the list (also an archived one: the write may arrive late), or a one-off by name. */
export async function logSupplement(
  db: Db,
  userId: string,
  tz: string,
  input: LogSupplementInput,
  source: "app" | "mcp",
): Promise<SupplementEntryDto> {
  let data: SupplementData;
  if (input.supplementId) {
    if (input.name !== undefined || input.nutrients !== undefined)
      throw new InvalidError("give supplementId, or name and nutrients, not both");
    const s = toDto(await find(db, userId, input.supplementId));
    data = { supplementId: s.id, name: s.name, nutrients: s.nutrients };
  } else {
    if (!input.name) throw new InvalidError("supplementId or name is required");
    data = { supplementId: null, name: input.name, nutrients: input.nutrients ?? {} };
  }
  const row = await logEntry(db, userId, tz, "supplement", {
    id: input.id,
    occurredAt: parseTime(input.time) ?? Date.now(),
    value: input.count ?? 1,
    data,
    source,
  });
  return toEntryDto(row);
}

/** Returns the entry's local date, or null when it didn't exist (idempotent). */
export async function deleteSupplementEntry(
  db: Db,
  userId: string,
  id: string,
): Promise<string | null> {
  return (await deleteEntry(db, userId, "supplement", id))?.localDate ?? null;
}
