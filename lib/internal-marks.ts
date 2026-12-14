/**
 * Pure derivation of internal marks from a transcribed college sheet.
 *
 * The sheets print one or more series components. Where a sheet identifies
 * Internal 1 / Internal 2 (or first/second series), those raw component marks
 * are kept on their printed scale. Where the sheet only reports a final total,
 * the split stays unavailable instead of being inferred.
 */
export interface AssessmentActivity {
  group: "Assessment" | "Assignment";
  name: string;
  maximum: number;
  weightPercent: number | null;
}

export interface AssessmentScore {
  score: number | null;
  notation: "NA" | null;
  percent: number | null;
}

export interface InternalRowInput {
  absent: boolean;
  total: number | null;
  attendancePercent: number | null;
  attended: number | null;
  held: number | null;
  scores: AssessmentScore[];
}

export interface DeriveInput {
  activities: AssessmentActivity[];
  maximum: number | null;
}

export interface DerivedInternal {
  maximum: number;
  inferredMaximum: boolean;
  internal: number | null;
  internal1: number | null;
  internal1Maximum: number | null;
  internal2: number | null;
  internal2Maximum: number | null;
  attendancePercent: number | null;
  attended: number | null;
  held: number | null;
}

export interface SummarizedInternal extends DerivedInternal {
  students: number;
  highest: number | null;
  lowest: number | null;
}

const round = (value: number) => Math.round(value * 100) / 100;
const mean = (values: number[]) =>
  values.length ? round(values.reduce((total, value) => total + value, 0) / values.length) : null;

const FIRST = /\bfirst\b|series\s*[-–]?\s*1\b|series\s*i\b|internal\s*[-–]?\s*1\b/i;
const SECOND = /\bsecond\b|series\s*[-–]?\s*2\b|series\s*ii\b|internal\s*[-–]?\s*2\b/i;

function seriesGroups(activities: AssessmentActivity[]) {
  const indexed = activities
    .map((activity, index) => ({ activity, index }))
    .filter(({ activity }) => activity.group === "Assessment");
  if (!indexed.length) return { first: [], second: [] };
  const first = indexed.filter(({ activity }) => FIRST.test(activity.name));
  const second = indexed.filter(({ activity }) => SECOND.test(activity.name));
  if (first.length && second.length) return { first, second };
  // A sheet with two unnamed series columns still prints them in order. A single
  // assessment column is treated as the first series only; no second split is
  // fabricated.
  if (!first.length && !second.length && indexed.length === 2)
    return { first: [indexed[0]], second: [indexed[1]] };
  if (!first.length && !second.length && indexed.length === 1)
    return { first: indexed, second: [] };
  return { first: [], second: [] };
}

function groupScore(group: { index: number }[], scores: AssessmentScore[]) {
  if (!group.length) return null;
  let total = 0;
  for (const { index } of group) {
    const value = scores[index];
    if (!value || value.notation === "NA" || value.score === null) return null;
    total += value.score;
  }
  return round(total);
}

function groupMaximum(group: { activity: AssessmentActivity }[]) {
  return group.length
    ? round(group.reduce((total, { activity }) => total + activity.maximum, 0))
    : null;
}

export function deriveInternal(sheet: DeriveInput, row: InternalRowInput): DerivedInternal {
  const { first, second } = seriesGroups(sheet.activities);
  return {
    maximum: sheet.maximum ?? 40,
    inferredMaximum: sheet.maximum === null,
    internal: row.absent ? null : row.total,
    internal1: row.absent ? null : groupScore(first, row.scores),
    internal1Maximum: groupMaximum(first),
    internal2: row.absent ? null : groupScore(second, row.scores),
    internal2Maximum: groupMaximum(second),
    attendancePercent: row.attendancePercent,
    attended: row.attended,
    held: row.held,
  };
}

export function summarizeInternal(sheet: DeriveInput, rows: InternalRowInput[]): SummarizedInternal {
  const derived = rows.map((row) => deriveInternal(sheet, row));
  const totals = derived
    .map((row) => row.internal)
    .filter((value): value is number => value !== null);
  const attendance = derived
    .map((row) => row.attendancePercent)
    .filter((value): value is number => value !== null);
  const firstTotal = derived.reduce<number | null>((sum, row) => {
    if (row.internal1 === null) return sum;
    return (sum ?? 0) + row.internal1;
  }, null);
  const secondTotal = derived.reduce<number | null>((sum, row) => {
    if (row.internal2 === null) return sum;
    return (sum ?? 0) + row.internal2;
  }, null);
  const firstCount = derived.filter((row) => row.internal1 !== null).length;
  const secondCount = derived.filter((row) => row.internal2 !== null).length;
  const hasCounts = rows.length > 0 && rows.every((row) => row.attended !== null && row.held !== null);
  return {
    maximum: derived[0]?.maximum ?? sheet.maximum ?? 40,
    inferredMaximum: sheet.maximum === null,
    internal: mean(totals),
    internal1: firstTotal === null || !firstCount ? null : round(firstTotal / firstCount),
    internal1Maximum: derived[0]?.internal1Maximum ?? groupMaximum(seriesGroups(sheet.activities).first),
    internal2: secondTotal === null || !secondCount ? null : round(secondTotal / secondCount),
    internal2Maximum: derived[0]?.internal2Maximum ?? groupMaximum(seriesGroups(sheet.activities).second),
    attendancePercent: mean(attendance),
    attended: hasCounts ? rows.reduce((total, row) => total + (row.attended ?? 0), 0) : null,
    held: hasCounts ? rows.reduce((total, row) => total + (row.held ?? 0), 0) : null,
    students: rows.length,
    highest: totals.length ? Math.max(...totals) : null,
    lowest: totals.length ? Math.min(...totals) : null,
  };
}
