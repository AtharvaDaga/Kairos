// Practical, plain-language suggestions used by the diagnosis in outcomes.js.
// They are written as habits a person can try next week, not as medical or professional advice.
//
// Two situations matter most:
//   approach - the effort is there but the result is not, so more hours alone will not fix it
//   time     - the effort is low and the result follows it, so the first fix is protecting the time

const A = {
  marks: {
    approach: [
      'Swap re-reading for testing yourself: do past papers or practice questions against the clock, then mark them with the answer scheme.',
      'Write down every question you lost marks on and sort them by topic. Spend your next sessions only on the two topics that cost you the most.',
      'Ask your tutor or a classmate for feedback on one graded piece. It tells you whether the gap is knowledge, exam technique or time management.',
      'Study in 45 to 50 minute blocks with a short break, hardest topic first, while you are freshest.',
    ],
    time: [
      'Put your study blocks in the planner before the week fills up, and treat them like a class you cannot skip.',
      'Start with sessions of 25 minutes. A session you actually do beats a long one you put off.',
      'Pick the two topics that carry the most marks and cover those first.',
    ],
  },
  response: {
    approach: [
      'Tailor each application: mirror the key words of the job post near the top of your CV and add two lines on why this company.',
      'Apply to fewer roles that fit well (you meet most of the requirements) instead of many that are a stretch.',
      'For your top five companies, message someone who works there before you apply. A referral usually beats a cold application.',
      'Follow up a week after applying with a short, polite note.',
    ],
    time: [
      'Set fixed application blocks, for example three 90 minute slots a week, so applying does not depend on motivation.',
      'Apply in the first two or three days a role is posted. Early applications are read more often.',
      'Keep a list of ten target companies and add one new application to it every day.',
    ],
  },
  health: {
    approach: [
      'Look at sleep, water and rest days before adding more training. Feeling poor despite effort usually points there.',
      'Keep one simple note each day (sleep hours, energy, mood) for two weeks. Patterns show up quickly.',
      'If you keep feeling unwell, talk to a doctor or health professional rather than pushing harder.',
    ],
    time: ['Anchor one health habit to a fixed time, such as a 20 minute walk after lunch, and protect it.', 'Make the habit smaller until it is easy, then build up.'],
  },
  fitness: {
    approach: [
      'More sessions may not help. Check that you are progressing a little each week (more weight, reps or distance) and taking rest days.',
      'Plan the next workout before you finish the current one, so every session has a purpose.',
    ],
    time: ['Book your workout blocks first and build the rest of the day around them.', 'Have a 15 minute fallback workout for busy days so the streak survives.'],
  },
  diet_felt: {
    approach: [
      'Check portions and timing before changing what you eat. Regular meals often matter more than perfect ones.',
      'Plan two or three default meals you enjoy and keep the ingredients stocked.',
    ],
    time: ['Do one meal prep session on your lightest day. It removes most of the weekday decisions.', 'Plan tomorrow\'s meals the evening before.'],
  },
  peace: {
    approach: [
      'Doing the habits without feeling calmer? Look at what drains you: late screens, an overfull week, or skipped breaks.',
      'Add 10 screen-free minutes before bed and one real break in the middle of the day.',
      'If low mood or stress keeps going for weeks, talking to someone you trust or a professional is a good next step.',
    ],
    time: ['Anchor 10 minutes of quiet to something you already do every day, like your morning drink.', 'Keep it small enough that you never skip it.'],
  },
  spirit: {
    approach: [
      'If the practice feels flat, change one thing: the time of day, the place, or the way you do it.',
      'Write one line afterwards about what stayed with you. It brings back the meaning.',
    ],
    time: ['Attach it to a fixed moment each day, such as right after you wake up.', 'Start with five minutes and keep that promise.'],
  },
  social: {
    approach: [
      'Pick quality over quantity: one unhurried hour with someone you care about can beat several rushed meetups.',
      'Plan the next catch-up before you say goodbye, so it does not depend on remembering later.',
    ],
    time: ['Put one social plan in the calendar each week before the week fills up.', 'Reply to one old message today and suggest a time to meet.'],
  },
};

const GENERIC = {
  approach: [
    'The effort is there, so look at the method rather than the hours: what exactly did you do in those sessions?',
    'Ask someone who gets the result you want what they do differently, then try one of their habits for a week.',
    'Change one thing for a week and see whether the result moves.',
  ],
  time: ['Put the time in the planner first, then fit everything else around it.', 'Make the habit smaller until you never skip it, then build up.'],
};

const DOMAIN_FALLBACK = { pro: 'marks', per: 'health', spi: 'spirit', soc: 'social' };

/** Up to three suggestions for an outcome and a diagnosis kind. */
export function tipsFor(outcome, kind, { morningBetter = false } = {}) {
  const key = A[outcome.id] ? outcome.id : A[DOMAIN_FALLBACK[outcome.domain]] && outcome.domain !== 'pro' ? DOMAIN_FALLBACK[outcome.domain] : null;
  const list = (key && A[key]?.[kind]) || GENERIC[kind] || [];
  const out = list.slice(0, 3);
  if (morningBetter && kind === 'time') out.push('Your morning blocks get finished far more often than evening ones, so move this to before noon.');
  return out.slice(0, 4);
}
