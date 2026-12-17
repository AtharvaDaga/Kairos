// The starting Terms of Use and Privacy notice. The "summary" lines feed the "Terms in brief" pop-up
// (one point per line, "Heading :: body"). Admins can publish a new version from the Admin tab.
// NOTE: this is plain-language placeholder wording, not legal advice. Have it reviewed before real use.
export const DEFAULT_POLICIES = [
  {
    kind: 'terms',
    version: '1.0',
    effective: '2026-09-14',
    summary: [
      'Kairos is a planning tool, not medical care :: Plans, Alber and any practitioner advice are general guidance. They are not medical, psychological or legal advice. Check with your doctor before changing your diet or exercise.',
      'You follow plans at your own risk :: Whatever diet or exercise you follow, Kairos and its company are not responsible for the outcome. We build tools to help you plan and track.',
      'Practitioners are independent :: We check their registration against the official register. We do not supervise or guarantee their advice. Ratings and reviews are from real clients.',
      'Alber is automated :: Suggestions come from reviewed content for your region and can still be wrong. Alber does not diagnose.',
      'Your information :: It stays private to you. A practitioner sees only what you choose to share, and you can stop at any time. The admin sees counts only. You can download or delete your data.',
      'Not for emergencies :: If you or someone else is in danger, call your local emergency number. Kairos does not monitor accounts in real time.',
    ].join('\n'),
    body: [
      '# Kairos Terms of Use (v1.0)',
      'These terms are a plain-language placeholder and should be reviewed by a lawyer before real-world use.',
      '## 1. What Kairos is',
      'Kairos is a personal planning and tracking tool. It is not a medical device and does not provide medical, psychological, dietary or legal advice. Information from Kairos, including from the Alber coach and from practitioners you connect with, is general guidance only.',
      '## 2. Use at your own risk',
      'You are responsible for decisions you make about your diet, exercise, health and life. Kairos and its makers are not liable for any outcome of following a plan, suggestion or review found in the app. Consult a qualified professional before making significant changes.',
      '## 3. Practitioners',
      'Dietitians, nutritionists, psychologists and counsellors on Kairos are independent professionals. We verify their registration against an official register before their client features unlock, but we do not employ, supervise or guarantee them. Ratings, reviews and success figures come from clients and are shown as given.',
      '## 4. Alber',
      'Alber is an automated coach. Its suggestions are drawn from reviewed, region-tagged content and may be incomplete or wrong. Alber does not diagnose or treat any condition.',
      '## 5. Your data',
      'Your planner, growth scores, notes and plans are private to you. A practitioner sees only the categories you explicitly share, and you may withdraw sharing at any time. Administrators see aggregate counts only, never your content. You can export or delete your data.',
      '## 6. Emergencies',
      'Kairos does not monitor your account and cannot respond to emergencies. If you or someone else is at risk, contact your local emergency services immediately.',
      '## 7. Changes',
      'We may publish new versions of these terms. Continued use after a new version is published means you accept it.',
    ].join('\n\n'),
  },
  {
    kind: 'privacy',
    version: '1.0',
    effective: '2026-09-14',
    summary: [
      'Where your data lives :: In the Postgres database on this computer. It is not sent to us.',
      'Health information :: Stored only so Kairos and practitioners you choose can help you plan. You consent to this when you sign up.',
      'Who can see it :: You, and any practitioner for the exact categories you share. Admins see counts only.',
      'Your control :: Stop sharing, export, or delete your data at any time.',
    ].join('\n'),
    body: [
      '# Kairos Privacy Notice (v1.0)',
      'This notice is a plain-language placeholder and should be reviewed before real-world use.',
      '## What we store',
      'Your account details, planner, growth scores, weekly notes, profile (which may include health-related information you enter), and any plans you create or import.',
      '## Where it is stored',
      'In the PostgreSQL database on the computer running Kairos. Your content is not transmitted to the makers of Kairos.',
      '## Health information',
      'If you enter health-related information (such as body goals or wellbeing notes), it is stored so that Kairos and any practitioner you choose to share with can help you plan. You agree to this storage when you create your account.',
      '## Sharing',
      'A practitioner only sees the categories you explicitly share on a per-connection basis. You can withdraw sharing at any time, which stops future access. Administrators see aggregate counts only.',
      '## Your rights',
      'You can export your data or delete your account and its data at any time from Security & privacy.',
    ].join('\n\n'),
  },
];

/** The current terms + privacy versions, for the sign-up form and consent records. */
export function liveVersions(rows) {
  const pick = (kind) => rows.filter((r) => r.kind === kind).sort((a, b) => (a.effective < b.effective ? 1 : -1))[0] || null;
  return { terms: pick('terms'), privacy: pick('privacy') };
}
