import { useEventAccount } from './useEvents';

export function useMyGroups() {
  return useEventAccount().groups;
}
