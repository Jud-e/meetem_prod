import { ImageSourcePropType } from 'react-native';
import { EventCategory, EventItem } from '@/types/models';

// Default cover photo per category. These are placeholder gradients: replace each file in
// assets/images/categories/ with a licensed photo (same file name, about 800x450, JPG).
const DEFAULTS: Record<EventCategory, ImageSourcePropType> = {
  sports: require('../../assets/images/categories/sports.jpg'),
  food: require('../../assets/images/categories/food.jpg'),
  music: require('../../assets/images/categories/music.jpg'),
  arts: require('../../assets/images/categories/arts.jpg'),
  learning: require('../../assets/images/categories/learning.jpg'),
  games: require('../../assets/images/categories/games.jpg'),
  outdoors: require('../../assets/images/categories/outdoors.jpg'),
  tech: require('../../assets/images/categories/tech.jpg'),
};

export function defaultImage(category: EventCategory): ImageSourcePropType {
  return DEFAULTS[category] ?? DEFAULTS.games;
}

/** The creator's uploaded cover if there is one, otherwise the category default. */
export function eventImage(event: Pick<EventItem, 'category' | 'imageData'>): ImageSourcePropType {
  return event.imageData ? { uri: event.imageData } : defaultImage(event.category);
}