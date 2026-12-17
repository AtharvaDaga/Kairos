// Tracker templates every install starts with. Admins can add more.
const sel = (key, label, options) => ({ key, label, type: 'select', options });
// The kind of business a company is in (the "Category" column of the job tracker).
const INDUSTRIES = ['IT', 'Software', 'Fintech', 'Banking & finance', 'Mechanical', 'Electrical', 'Healthcare', 'Consulting', 'Manufacturing', 'Other'];

export const BUILTIN_TEMPLATES = [
  {
    key: 'job_applications', name: 'Job applications', description: 'Board from Saved to Offer, with follow-up dates',
    board_field: 'status', area_id: 'search', follow_field: 'follow_up',
    fields: [
      { key: 'company', label: 'Company', type: 'text' },
      sel('category', 'Category', INDUSTRIES),
      { key: 'role', label: 'Role', type: 'text' },
      { key: 'location', label: 'Location', type: 'text' },
      sel('status', 'Status', ['Saved', 'Applied', 'Response', 'Interview', 'Offer', 'Closed']),
      { key: 'applied_on', label: 'Applied on', type: 'date' },
      sel('source', 'Source', ['LinkedIn', 'Company site', 'Referral', 'Recruiter', 'Other']),
      { key: 'connection', label: 'Connection', type: 'text' },
      { key: 'network_event', label: 'Networking event', type: 'text' },
      { key: 'salary', label: 'Salary range', type: 'text' },
      { key: 'follow_up', label: 'Follow up on', type: 'date' },
      { key: 'link', label: 'Link', type: 'url' },
      { key: 'notes', label: 'Notes', type: 'longtext' },
    ],
  },
  {
    key: 'networking', name: 'Networking contacts', description: 'People, where you met, and when to follow up',
    board_field: 'stage', area_id: 'net', follow_field: 'follow_up',
    fields: [
      { key: 'person', label: 'Person', type: 'text' },
      { key: 'company', label: 'Company', type: 'text' },
      sel('stage', 'Stage', ['To contact', 'Messaged', 'Replied', 'Met', 'Keep warm']),
      { key: 'last_contact', label: 'Last contact', type: 'date' },
      { key: 'follow_up', label: 'Follow up on', type: 'date' },
      { key: 'link', label: 'Profile link', type: 'url' },
      { key: 'notes', label: 'Notes', type: 'longtext' },
    ],
  },
  {
    key: 'assignments', name: 'Assignments', description: 'Due dates, progress and grades',
    board_field: 'status', area_id: 'uni', follow_field: 'due',
    fields: [
      { key: 'title', label: 'Assignment', type: 'text' },
      { key: 'course', label: 'Course', type: 'text' },
      sel('status', 'Status', ['Not started', 'In progress', 'Review', 'Submitted']),
      { key: 'due', label: 'Due', type: 'date' },
      { key: 'grade', label: 'Grade', type: 'number' },
      { key: 'notes', label: 'Notes', type: 'longtext' },
    ],
  },
  {
    key: 'workout_log', name: 'Workout log', description: 'Exercise, sets and notes',
    board_field: null, area_id: 'ex', follow_field: null,
    fields: [
      { key: 'date', label: 'Date', type: 'date' },
      { key: 'exercise', label: 'Exercise', type: 'text' },
      { key: 'sets', label: 'Sets', type: 'number' },
      { key: 'reps', label: 'Reps', type: 'number' },
      { key: 'weight', label: 'Weight (kg)', type: 'number' },
      { key: 'notes', label: 'Notes', type: 'longtext' },
    ],
  },
  {
    key: 'reading_list', name: 'Reading list', description: 'Books and articles with status and rating',
    board_field: 'status', area_id: 'study', follow_field: null,
    fields: [
      { key: 'title', label: 'Title', type: 'text' },
      { key: 'author', label: 'Author', type: 'text' },
      sel('status', 'Status', ['Want to read', 'Reading', 'Finished']),
      { key: 'rating', label: 'Rating (1-5)', type: 'number' },
      { key: 'notes', label: 'Notes', type: 'longtext' },
    ],
  },
  {
    key: 'expense_log', name: 'Expense log', description: 'Amount and category for each spend',
    board_field: null, area_id: null, follow_field: null,
    fields: [
      { key: 'date', label: 'Date', type: 'date' },
      { key: 'item', label: 'Item', type: 'text' },
      { key: 'amount', label: 'Amount', type: 'number' },
      sel('category', 'Category', ['Food', 'Transport', 'Study', 'Health', 'Fun', 'Other']),
    ],
  },
  {
    key: 'blank', name: 'Blank', description: 'Start with one field and build your own',
    board_field: null, area_id: null, follow_field: null,
    fields: [{ key: 'name', label: 'Name', type: 'text' }, { key: 'notes', label: 'Notes', type: 'longtext' }],
  },
];

export const FIELD_TYPES = ['text', 'longtext', 'select', 'date', 'number', 'url', 'checkbox'];

/** Clean up a field list coming from the browser. */
export function sanitizeFields(raw) {
  const seen = new Set();
  const out = [];
  for (const f of Array.isArray(raw) ? raw : []) {
    const label = String(f?.label || '').trim().slice(0, 40);
    if (!label) continue;
    let key = String(f?.key || label).toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '').slice(0, 30) || 'field';
    while (seen.has(key)) key += '_';
    seen.add(key);
    const type = FIELD_TYPES.includes(f?.type) ? f.type : 'text';
    const field = { key, label, type };
    if (type === 'select') {
      field.options = (Array.isArray(f.options) ? f.options : []).map((o) => String(o).trim().slice(0, 30)).filter(Boolean).slice(0, 12);
      if (!field.options.length) field.options = ['Option 1'];
    }
    out.push(field);
    if (out.length >= 20) break;
  }
  return out;
}
