import { EventItem } from "../types/models";

// From the product brief (section 4.2): UGC events need at least this many
// interested users before a group can be created. Sourced events bypass
// the threshold entirely.
export const INTEREST_THRESHOLD = 3;

export function canCreateGroup(event: EventItem): boolean {
  if (!event.isUgc) return true;
  return event.interestCount >= INTEREST_THRESHOLD;
}
