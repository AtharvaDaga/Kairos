// Example tasks shown the first time a week is empty, so it's obvious what
// the app does before anyone has clicked anything. Each is flagged
// `isExample: true` so they render distinctly (dashed outline, "example" tag),
// are never written to the database, and disappear as soon as the week has
// any real task in it (or via "Clear examples" in the toolbar).
let seq = 0;
function id() {
  seq += 1;
  return `example-${seq}`;
}

export function sampleTasks() {
  return [
    { id: id(), day: 0, start: 9 * 60, duration: 30, title: 'Team standup', notes: '', priority: false, category: 'work', isExample: true },
    { id: id(), day: 0, start: 12 * 60, duration: 45, title: 'Lunch', notes: '', priority: false, category: 'personal', isExample: true },
    {
      id: id(),
      day: 2,
      start: 14 * 60,
      duration: 90,
      title: 'Client call',
      notes: 'Prep the Q3 numbers beforehand — this is where the notes field shows up.',
      priority: true,
      category: 'focus',
      isExample: true,
    },
    { id: id(), day: 4, start: 17 * 60 + 30, duration: 60, title: 'Gym', notes: '', priority: false, category: 'health', isExample: true },
  ];
}
