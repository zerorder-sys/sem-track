import { describe, expect, it } from "vitest";
import {
  deriveInternal,
  summarizeInternal,
  type AssessmentActivity,
  type InternalRowInput,
} from "@/lib/internal-marks";

const activity = (
  name: string,
  maximum: number,
  group: AssessmentActivity["group"] = "Assessment",
): AssessmentActivity => ({ group, name, maximum, weightPercent: null });
const score = (value: number | null, notation: "NA" | null = null) => ({
  score: value,
  notation,
  percent: null,
});
const row = (overrides: Partial<InternalRowInput> = {}): InternalRowInput => ({
  absent: false,
  total: 30,
  attended: 18,
  held: 20,
  attendancePercent: 90,
  scores: [],
  ...overrides,
});

describe("internal mark derivation", () => {
  it("combines every first-series and second-series column on the printed scale", () => {
    const sheet = {
      maximum: 40,
      activities: [
        activity("First Series", 20),
        activity("First Series BEE", 20),
        activity("Second Series Eletrical", 20),
        activity("Second Series", 20),
      ],
    };
    const derived = deriveInternal(
      sheet,
      row({ total: 30, scores: [score(18), score(17), score(16), score(15)] }),
    );
    expect(derived.internal1).toBe(35);
    expect(derived.internal1Maximum).toBe(40);
    expect(derived.internal2).toBe(31);
    expect(derived.internal2Maximum).toBe(40);
    expect(derived.internal).toBe(30);
    expect(derived.attendancePercent).toBe(90);
  });

  it("splits two unnamed assessment columns in their printed order", () => {
    const derived = deriveInternal(
      { maximum: 40, activities: [activity("Series test", 40), activity("Series test", 40)] },
      row({ scores: [score(10), score(20)] }),
    );
    expect(derived.internal1).toBe(10);
    expect(derived.internal2).toBe(20);
  });

  it("treats a single assessment column as Internal 1 and does not invent Internal 2", () => {
    const derived = deriveInternal(
      { maximum: 40, activities: [activity("Quiz", 20), activity("Assignment", 15, "Assignment")] },
      row({ total: 12, scores: [score(12), score(0)] }),
    );
    expect(derived.internal1).toBe(12);
    expect(derived.internal1Maximum).toBe(20);
    expect(derived.internal2).toBeNull();
    expect(derived.internal2Maximum).toBeNull();
  });

  it("keeps the split unavailable when the sheet reports only a total", () => {
    const derived = deriveInternal(
      { maximum: null, activities: [] },
      row({ total: 34.5, scores: [] }),
    );
    expect(derived.internal).toBe(34.5);
    expect(derived.maximum).toBe(40);
    expect(derived.inferredMaximum).toBe(true);
    expect(derived.internal1).toBeNull();
    expect(derived.internal2).toBeNull();
  });

  it("does not report a mark for an absent row", () => {
    const derived = deriveInternal(
      {
        maximum: 40,
        activities: [activity("First Series", 40), activity("Second Series", 40)],
      },
      row({ absent: true, total: null, scores: [score(20), score(20)] }),
    );
    expect(derived.internal).toBeNull();
    expect(derived.internal1).toBeNull();
    expect(derived.internal2).toBeNull();
    expect(derived.attendancePercent).toBe(90);
  });

  it("invalidates only the series that contains an NA entry", () => {
    const derived = deriveInternal(
      {
        maximum: 40,
        activities: [activity("First Series", 40), activity("Second Series", 40)],
      },
      row({ scores: [score(null, "NA"), score(20)] }),
    );
    expect(derived.internal1).toBeNull();
    expect(derived.internal2).toBe(20);
  });
});

describe("internal sheet summary", () => {
  const sheet = {
    maximum: 40,
    activities: [
      activity("Internal 1", 40),
      activity("Internal 2", 40),
      activity("Assignment", 15, "Assignment"),
    ],
  };

  it("averages totals and series marks without counting absent rows", () => {
    const summary = summarizeInternal(sheet, [
      row({ total: 30, scores: [score(10), score(20), score(5)] }),
      row({ total: 25, scores: [score(30), score(40), score(10)] }),
      row({
        absent: true,
        total: null,
        attendancePercent: null,
        attended: null,
        held: null,
        scores: [score(null), score(null), score(null)],
      }),
    ]);
    expect(summary.internal).toBe(27.5);
    expect(summary.internal1).toBe(20);
    expect(summary.internal2).toBe(30);
    expect(summary.highest).toBe(30);
    expect(summary.lowest).toBe(25);
    expect(summary.attendancePercent).toBe(90);
    expect(summary.students).toBe(3);
    expect(summary.attended).toBeNull();
    expect(summary.held).toBeNull();
  });

  it("sums attendance counts only when every row reports them", () => {
    const summary = summarizeInternal(sheet, [
      row({ total: 20, scores: [score(1), score(2), score(3)] }),
      row({ total: 30, scores: [score(4), score(5), score(6)] }),
    ]);
    expect(summary.attended).toBe(36);
    expect(summary.held).toBe(40);
    expect(summary.attendancePercent).toBe(90);
  });
});
