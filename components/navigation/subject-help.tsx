"use client";
import { HelpCircle } from "lucide-react";
import { Modal } from "@/components/ui/dialog";
import type { SubjectReference } from "@/types/academic";

export function SubjectHelp({ subjects }: { subjects: SubjectReference[] }) {
  return (
    <Modal
      title="Subject code guide"
      description="Match the course codes on sheets, marks and examinations to their subject names."
      trigger={
        <button
          type="button"
          className="help-fab"
          aria-label="Open subject code guide"
          title="Subject code guide"
        >
          <HelpCircle size={23} aria-hidden="true" />
        </button>
      }
    >
      {subjects.length ? (
        <div className="table-wrap help-table">
          <table>
            <caption className="sr-only">Subject codes and names</caption>
            <thead>
              <tr>
                <th scope="col">Code</th>
                <th scope="col">Subject</th>
                <th scope="col">Credits</th>
              </tr>
            </thead>
            <tbody>
              {subjects.map((subject) => (
                <tr key={`${subject.code}-${subject.name}`}>
                  <td>
                    <strong>{subject.code}</strong>
                  </td>
                  <td>{subject.name}</td>
                  <td>{subject.credits}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <p>No active subjects are configured yet.</p>
      )}
      <p className="panel-sub help-note">
        Codes come from the active subject catalog. Ask your department if a code is missing.
      </p>
    </Modal>
  );
}
