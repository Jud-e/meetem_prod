import { Ionicons } from '@expo/vector-icons';
import type { ComponentProps } from 'react';

const glyphs = {
  venue: 'location-outline',
  expand: 'chevron-down',
  collapse: 'chevron-up',
  reply: 'return-down-forward-outline',
  dismiss: 'close',
  first: 'footsteps',
  topics: 'color-palette',
  morning: 'sunny',
  night: 'moon',
  weekend: 'compass',
  social: 'people',
  legend: 'trophy',
  locked: 'lock-closed-outline',
} as const satisfies Record<string, ComponentProps<typeof Ionicons>['name']>;

export type MeetIconName = keyof typeof glyphs;

export function MeetIcon({ name, color, size = 18 }: {
  name: MeetIconName;
  color: string;
  size?: number;
}) {
  return <Ionicons accessible={false} name={glyphs[name]} size={size} color={color} />;
}
