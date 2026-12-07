"use client";
import { Button } from "@/components/ui/button";
import { Modal } from "@/components/ui/dialog";

type AssessmentDetailsData = {
  name: string;
  roll: number;
  attendance: string;
  total: string;
  summary: { label: string; value: string }[] | null;
  activities: { label: string; score: string; weight: string }[];
};

export function AssessmentDetails({ name, roll, attendance, total, summary, activities }: AssessmentDetailsData) {
  return (
    <Modal
      trigger={
        <Button variant="secondary" className="details-button" aria-label={`View assessment breakdown for ${name}`}>
          View
        </Button>
      }
      title={name}
      description={`Sheet roll ${roll} · Attendance ${attendance} · Internal marks ${total}`}
    >
      {summary && (
        <dl className="details-summary">
          {summary.map((item) => (
            <div key={item.label} className="liquid-glass">
              <dt>{item.label}</dt>
              <dd>{item.value}</dd>
            </div>
          ))}
        </dl>
      )}
      {activities.length > 0 && (
        <div className="table-wrap details-table">
          <table>
            <thead>
              <tr>
                <th scope="col">Component</th>
                <th scope="col">Score</th>
                <th scope="col">Weight</th>
              </tr>
            </thead>
            <tbody>
              {activities.map((activity, index) => (
                <tr key={index}>
                  <td>{activity.label}</td>
                  <td>{activity.score}</td>
                  <td>{activity.weight || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <small className="details-note">NA is printed on the sheet. A dash means the field was blank.</small>
    </Modal>
  );
}
