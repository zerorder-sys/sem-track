// Synthetic report for exercising printed values independently of the exam ledger.
export function assessmentFixture(name: string) {
  return {
    key: "fixture-internal",
    courseCode: "FIX201",
    courseName: "Fixture internal assessment",
    source: "Synthetic college sheet",
    ltpCredits: null,
    maximum: 40,
    summaryMaxima: { attendance: 5, assessments: 20, assignments: 15 },
    statistics: null,
    activities: [
      { group: "Assessment", name: "Fixture series", maximum: 20, weightPercent: null },
      { group: "Assignment", name: "Fixture assignment", maximum: 15, weightPercent: null },
    ],
    rows: [{
      roll: 9,
      sourceName: name,
      attended: 7,
      held: 8,
      attendancePercent: 87.5,
      absent: false,
      total: 12.5,
      scores: [{ score: null, notation: "NA", percent: null }, { score: 0, notation: null, percent: 0 }],
      summary: { attendance: null, assessments: 12.5, assignments: 0 },
    }],
  };
}
