// lib/suggested-questions.ts
// Every question here is about a whole category (see category-search.ts), so
// clicking one is answered in the browser and uses no Gemini tokens.

import { findCategory } from './category-search';

export const STARTER_QUESTIONS = [
  'What are the key skills?',
  'Summarize the experience',
  'What projects have been completed?',
];

const ALL_QUESTIONS = [
  ...STARTER_QUESTIONS,
  "What is Cheryl's education?",
  'What certifications does Cheryl have?',
];

/** Suggestions on topics the visitor hasn't asked about yet. */
export function getFollowUpQuestions(asked: string[], limit = 3): string[] {
  const askedCategories = new Set(asked.map(findCategory));
  return ALL_QUESTIONS.filter(q => !askedCategories.has(findCategory(q))).slice(0, limit);
}
