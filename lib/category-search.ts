// lib/category-search.ts
// Recognises questions about a whole part of the resume, such as "Summarize
// work experience" or "List recent projects". The chat answers
// these in the browser by listing every matching section, with no AI call.

type Category = 'experience' | 'projects' | 'skills' | 'education' | 'certifications';

interface Section {
  section_key: string;
  title: string;
  content: string;
}

export interface CategoryResult<T extends Section> {
  item: T;
  detail: string; // text shown under the title
}

const CATEGORY_WORDS: Record<Category, string[]> = {
  experience: [
    'experience', 'experiences', 'job', 'jobs', 'career', 'employment', 'employer',
    'employers', 'company', 'companies', 'role', 'roles', 'position', 'positions',
  ],
  projects: ['project', 'projects'],
  skills: ['skill', 'skills', 'skillset', 'technologies'],
  education: [
    'education', 'degree', 'degrees', 'school', 'schools', 'college', 'university',
    'study', 'studied',
  ],
  certifications: ['certification', 'certifications', 'certificate', 'certificates', 'certs'],
};

// Used with any category ("projects she worked on"), so they don't pick one.
const SHARED_WORDS = new Set(['work', 'worked', 'working', 'history']);

// Words that don't narrow a question down. Any word not listed here, such as a
// company or a technology, means the question is specific and needs a real search.
const FILLER_WORDS = new Set([
  'a', 'about', 'all', 'an', 'and', 'are', 'at', 'been', 'by', 'can', 'cheryl', 'cheryls',
  'complete', 'completed', 'describe', 'did', 'do', 'does', 'done', 'each', 'every',
  'fernandes', 'for', 'full', 'give', 'had', 'has', 'have', 'her', 'how', 'in', 'is',
  'key', 'list', 'main', 'many', 'me', 'of', 'on', 'overview', 'please', 'professional',
  'resume', 'set', 'she', 'show', 'summarise', 'summarize', 'summary', 'technical', 'tell',
  'the', 'to', 'was', 'were', 'what', 'whats', 'where', 'which', 'with', 'you',
]);

// "Recent projects" and "current skills" still mean the whole list, which is
// newest first. "Current job" means one job, so it needs a real answer.
const TIME_WORDS = new Set(['current', 'recent']);

export function findCategory(question: string): Category | null {
  const words = question
    .toLowerCase()
    .replace(/[^\w\s]/g, '')
    .split(/\s+/)
    .filter(w => w && !FILLER_WORDS.has(w));

  const found = new Set<Category>();
  for (const word of words) {
    if (SHARED_WORDS.has(word) || TIME_WORDS.has(word)) continue;
    const category = (Object.keys(CATEGORY_WORDS) as Category[])
      .find(c => CATEGORY_WORDS[c].includes(word));
    if (!category) return null;
    found.add(category);
  }

  if (words.some(w => TIME_WORDS.has(w)) && (found.size === 0 || found.has('experience'))) {
    return null;
  }
  if (found.size === 1) return [...found][0];
  // "Where has Cheryl worked?" or "work history", but not "How does this work?"
  if (found.size === 0 && (words.includes('worked') || words.includes('history'))) {
    return 'experience';
  }
  return null;
}

const KEY_PREFIX: Record<Category, string> = {
  experience: 'experience.', // the dot leaves out experience_overview
  projects: 'project.',
  skills: 'skills.',
  education: 'education.',
  certifications: 'certifications',
};

const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
const DATE_RANGE = /([A-Z][a-z]+ \d{4})\s*[–-]\s*(Present|[A-Z][a-z]+ \d{4})/;

function monthNumber(date: string): number {
  if (date === 'Present') return Infinity;
  const [month, year] = date.split(' ');
  return Number(year) * 12 + MONTHS.indexOf(month.slice(0, 3).toLowerCase());
}

function getDates(section: Section) {
  const match = `${section.title}\n${section.content}`.match(DATE_RANGE);
  return match
    ? { text: `${match[1]} – ${match[2]}`, start: monthNumber(match[1]), end: monthNumber(match[2]) }
    : { text: '', start: 0, end: 0 };
}

/** Every section in the category the question asks about, newest first. */
export function searchByCategory<T extends Section>(
  question: string,
  sections: T[]
): CategoryResult<T>[] {
  const category = findCategory(question);
  if (!category) return [];

  return sections
    .filter(s => s.section_key.startsWith(KEY_PREFIX[category]))
    .map(item => ({ item, dates: getDates(item) }))
    .sort((a, b) =>
      a.dates.end === b.dates.end ? b.dates.start - a.dates.start : b.dates.end - a.dates.end
    )
    .map(({ item, dates }) => ({
      item,
      detail: category === 'experience' ? dates.text : item.content,
    }));
}
