// Task categories: each gets its own colour in the calendar.
export const CATEGORIES = [
  { id: 'work', label: 'Work' },
  { id: 'focus', label: 'Focus' },
  { id: 'health', label: 'Health' },
  { id: 'personal', label: 'Personal' },
];

export const DEFAULT_CATEGORY = 'work';

export function categoryOf(task) {
  return CATEGORIES.some((c) => c.id === task.category) ? task.category : DEFAULT_CATEGORY;
}
