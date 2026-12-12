// Edition 12 — Nigerian school structure and report card formats (data only; pure JavaScript, server and browser).
// Default subject lists are starting points a school edits; they are not a statement of any official curriculum.

/** Default subjects when a new class arm is created, by level. */
export const LEVEL_SUBJECTS = {
  'Early Childhood': ['English Language', 'Mathematics', 'Bible Knowledge', 'Social Habit', 'Basic Science', 'Speech Training', 'Health Habit', 'Rhymes', 'Physical Health Education', 'Colouring'],
  Primary: ['English Studies', 'Mathematics', 'Basic Science and Technology', 'Social Studies', 'Civic Education', 'Christian Religious Studies', 'Cultural and Creative Arts', 'Physical and Health Education', 'Yoruba Language', 'Computer Studies', 'Verbal Reasoning', 'Quantitative Reasoning'],
  'Junior Secondary': ['English Studies', 'Mathematics', 'Basic Science', 'Basic Technology', 'Social Studies', 'Civic Education', 'Business Studies', 'Computer Studies', 'Yoruba Language'],
  'Senior Secondary': ['English Language', 'Mathematics', 'Civic Education', 'Biology', 'Physics', 'Chemistry', 'Economics', 'Government', 'Literature in English', 'Agricultural Science', 'Data Processing'],
};

/** The format a new class starts from, by level (every field stays editable). */
export const LEVEL_PRESET = { 'Early Childhood': 'ng-sample-tae', Primary: 'ng-primary-30-70', 'Junior Secondary': 'ng-jss-40-60', 'Senior Secondary': 'ng-jss-40-60' };

/** Short subject keys: first letters, unique within the class. */
export function subjectIds(names) {
  const used = new Set();
  return names.map(name => {
    const w = name.toLowerCase().replace(/[^a-z ]/g, '').split(' ').filter(x => x && !['and', 'of', 'in'].includes(x));
    let id = (w.length > 1 ? w.map(x => x[0]).join('') : w[0].slice(0, 3)).slice(0, 4);
    for (let i = 2; used.has(id); i++) id = id.slice(0, 3) + i;
    used.add(id); return { id, name };
  });
}

/**
 * The report card formats Nigerian schools use, as LearnX produces them. Every format is a combination of the same
 * three settings (assessment components, grading scale, how the term is calculated) — so a school picks one per term.
 */
export const FORMATS = [
  { id: 'first-term', term: 1, mode: 'TERM_ONLY', title: 'First Term · this term only',
    columns: 'Subject · Test · Assignment · Exam · Total · Remark · Grade', when: 'Every school, First Term. Continuous assessment and the exam for this term only.',
    matches: 'Sample card 1 (First Term)' },
  { id: 'second-term-with-first', term: 2, mode: 'TERM_WITH_PREVIOUS', title: 'Second Term · with the First Term total shown',
    columns: 'Subject · 1st Term Total · Test · Assignment · Exam · 2nd Term Total · Remark · Grade', when: 'Schools that grade Second Term on its own but print the First Term total for reference.',
    matches: 'Sample card 2 (Second Term)' },
  { id: 'second-term-only', term: 2, mode: 'TERM_ONLY', title: 'Second Term · this term only',
    columns: 'Subject · Test · Assignment · Exam · Total · Remark · Grade', when: 'Schools whose Second Term report is based solely on Second Term work.' },
  { id: 'second-term-cumulative', term: 2, mode: 'CUMULATIVE_AVERAGE', title: 'Second Term · cumulative (First + Second)',
    columns: 'Subject · 1st Term Total · this term · 2nd Term Total · Cumulative average · Remark · Grade', when: 'Schools that report a running result from the First and Second Terms.' },
  { id: 'third-term-cumulative', term: 3, mode: 'CUMULATIVE_AVERAGE', title: 'Third Term · cumulative end-of-session report',
    columns: 'Subject · 1st Term Total · 2nd Term Total · Test · Assignment · Exam · 3rd Term Total · Cumulative · Remark · Grade', when: 'The end-of-session report used for promotion: each subject averaged over the three terms, session average, position and promotion decision.',
    matches: 'Sample card 3 (Third Term)' },
  { id: 'third-term-only', term: 3, mode: 'TERM_ONLY', title: 'Third Term · this term only',
    columns: 'Subject · Test · Assignment · Exam · Total · Remark · Grade', when: 'Schools that issue a term-only Third Term card (often alongside a separate session report).' },
  { id: 'weighted-session', term: 3, mode: 'WEIGHTED', title: 'Third Term · weighted session (e.g. 30/30/40)',
    columns: 'Subject · 1st · 2nd · 3rd Term Totals · Weighted average · Remark · Grade', when: 'Schools that weight the terms differently, e.g. Third Term counts 40%.' },
];
