import type { Profile } from "../../domain/legacy";
import type { WorkoutPlan } from "../../plans";
import { Sheet } from "../../ui/Sheet";
import { recommendPlan } from "./recommendation";
import { ProgramPreview } from "./ProgramPreview";

export function ProgramPicker({ profile, onClose, onUse }: { profile: Profile; onClose: () => void; onUse: (plan: WorkoutPlan) => void }) {
  const recommendation = recommendPlan(profile);
  return <Sheet title="Find a plan" onClose={onClose} footer={<button className="primary program-use" onClick={() => onUse({ ...recommendation.plan, id: crypto.randomUUID() })}>Use this plan</button>}>
    <ProgramPreview recommendation={recommendation}/>
  </Sheet>;
}
