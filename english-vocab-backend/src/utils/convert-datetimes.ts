import { QueryRunner } from 'typeorm';
import { offsetMs } from './timezone.util';

const HOUR_MS = 3_600_000;
const MINUTE_MS = 60_000;
const MARGIN_MS = 3 * 24 * HOUR_MS;

/** A stretch of time with one UTC offset (e.g. winter time in Warsaw). Open ends are null. */
export type OffsetSpan = { fromUtc: number | null; toUtc: number | null; offset: number };

/** The periods of constant offset of `timeZone` between two instants (daylight saving changes split them). */
export function offsetSpans(timeZone: string, startUtc: number, endUtc: number): OffsetSpan[] {
  const spans: OffsetSpan[] = [];
  let spanStart: number | null = null;
  let offset = offsetMs(new Date(startUtc), timeZone);

  for (let hour = startUtc + HOUR_MS; hour <= endUtc + HOUR_MS; hour += HOUR_MS) {
    const next = offsetMs(new Date(hour), timeZone);
    if (next === offset) continue;
    // Changed within the last hour: find the minute.
    let change = hour - HOUR_MS;
    while (offsetMs(new Date(change), timeZone) === offset) change += MINUTE_MS;
    spans.push({ fromUtc: spanStart, toUtc: change, offset });
    spanStart = change;
    offset = next;
  }
  spans.push({ fromUtc: spanStart, toUtc: null, offset });
  return spans;
}

function sqlDatetime(ms: number): string {
  return new Date(ms).toISOString().slice(0, 23).replace('T', ' ');
}

export type DatetimeColumn = { table: string; column: string };

/**
 * Rewrites stored datetimes between wall-clock time in `timeZone` and UTC, with the offset that
 * was in force at each moment. Plain SQL arithmetic: MySQL needs no time zone tables. One UPDATE
 * per column; each row is matched against its original value, so it moves exactly once.
 */
export async function convertDatetimes(
  queryRunner: QueryRunner,
  columns: DatetimeColumn[],
  timeZone: string,
  direction: 'toUtc' | 'fromUtc',
): Promise<void> {
  for (const { table, column } of columns) {
    const [range] = (await queryRunner.query(
      `SELECT DATE_FORMAT(MIN(\`${column}\`), '%Y-%m-%dT%H:%i:%s') AS min, DATE_FORMAT(MAX(\`${column}\`), '%Y-%m-%dT%H:%i:%s') AS max FROM \`${table}\``,
    )) as { min: string | null; max: string | null }[];
    if (!range?.min || !range.max) continue;

    const spans = offsetSpans(
      timeZone,
      Date.parse(`${range.min}Z`) - MARGIN_MS,
      Date.parse(`${range.max}Z`) + MARGIN_MS,
    );
    if (spans.every((span) => span.offset === 0)) continue;

    const cases: string[] = [];
    const params: string[] = [];
    for (const span of spans) {
      // toUtc: the stored value is the wall clock, so the span is shifted by its offset.
      const shift = direction === 'toUtc' ? span.offset : 0;
      const conditions: string[] = [];
      if (span.fromUtc !== null) {
        conditions.push(`\`${column}\` >= ?`);
        params.push(sqlDatetime(span.fromUtc + shift));
      }
      if (span.toUtc !== null) {
        conditions.push(`\`${column}\` < ?`);
        params.push(sqlDatetime(span.toUtc + shift));
      }
      const seconds = (direction === 'toUtc' ? -span.offset : span.offset) / 1000;
      cases.push(`WHEN ${conditions.join(' AND ') || 'TRUE'} THEN \`${column}\` + INTERVAL ${seconds} SECOND`);
    }

    await queryRunner.query(
      `UPDATE \`${table}\` SET \`${column}\` = CASE ${cases.join(' ')} ELSE \`${column}\` END WHERE \`${column}\` IS NOT NULL`,
      params,
    );
  }
}
