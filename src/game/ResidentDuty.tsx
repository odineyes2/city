import type { Duty } from "../residentDuty";
import "./resident-duty.css";

export default function ResidentDuty({ duty, id }: { duty: Duty; id?: string }) {
  return <span id={id} className="resident-duty" data-duty={duty.kind} title={duty.label}>{duty.label}</span>;
}
