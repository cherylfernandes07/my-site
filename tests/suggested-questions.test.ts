import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { searchByCategory } from '@/lib/category-search';
import { parseResumeXml } from '@/lib/resume-parser';
import { getFollowUpQuestions, STARTER_QUESTIONS } from '@/lib/suggested-questions';

describe('getFollowUpQuestions', () => {
  it('offers three questions after a specific question', () => {
    expect(getFollowUpQuestions(['What did Cheryl do at VitalConnect?'])).toEqual(STARTER_QUESTIONS);
  });

  it('skips topics already asked about, however they were worded', () => {
    expect(getFollowUpQuestions(['Summarize Work Experience', 'List her skills'])).toEqual([
      'What projects have been completed?',
      "What is Cheryl's education?",
      'What certifications does Cheryl have?',
    ]);
  });

  it('offers nothing once every topic has been covered', () => {
    expect(getFollowUpQuestions(['skills', 'experience', 'projects', 'education', 'certifications'])).toEqual([]);
  });

  it('only suggests questions the browser can answer without Gemini', () => {
    const xml = fs.readFileSync(path.join(process.cwd(), 'public/assets/docs/resume_template.xml'), 'utf-8');
    const sections = parseResumeXml(xml);
    const unanswered = getFollowUpQuestions([], Infinity)
      .filter(q => searchByCategory(q, sections).length === 0);
    expect(unanswered).toEqual([]);
  });
});
