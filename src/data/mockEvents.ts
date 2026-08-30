import { EventItem } from "../types/models";

function hoursFromNow(h: number): string {
  return new Date(Date.now() + h * 3600_000).toISOString();
}
function daysFromNow(d: number, h = 0): string {
  return new Date(Date.now() + d * 86_400_000 + h * 3600_000).toISOString();
}

export const mockEvents: EventItem[] = [
  { id: "e1", name: "Sunset Beach Volleyball", time: hoursFromNow(3), lat: 49.2827, lng: -123.144, interestCount: 14, isUgc: false },
  { id: "e2", name: "Gastown Night Market", time: hoursFromNow(5), lat: 49.2837, lng: -123.1064, interestCount: 42, isUgc: false },
  { id: "e3", name: "Trivia Night @ The Cambie", time: daysFromNow(1, 1), lat: 49.2807, lng: -123.118, interestCount: 8, isUgc: false },
  { id: "e4", name: "New West Pier Meetup", time: hoursFromNow(6), lat: 49.2057, lng: -122.911, interestCount: 2, isUgc: true },
  { id: "e5", name: "Surrey Tech Mixer", time: daysFromNow(2), lat: 49.1913, lng: -122.849, interestCount: 27, isUgc: false },
  { id: "e6", name: "Douglas College Board Games", time: daysFromNow(1, 4), lat: 49.2038, lng: -122.9114, interestCount: 5, isUgc: true },
];

export function getEventById(id: string): EventItem | undefined {
  return mockEvents.find((e) => e.id === id);
}
