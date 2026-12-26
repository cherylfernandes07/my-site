import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { findCategory, searchByCategory } from '@/lib/category-search';
import { parseResumeXml } from '@/lib/resume-parser';

describe('findCategory', () => {
  it.each([
    ['Summarize Work Experience', 'experience'],
    ['Summarize the experience', 'experience'],
    ['List work experience', 'experience'],
    ['List recent projects', 'projects'],
    ["List Cheryl's current skill set", 'skills'],
    ['Where has Cheryl worked?', 'experience'],
    ['List every company Cheryl worked for', 'experience'],
    ['What projects have been completed?', 'projects'],
    ['What projects has she worked on?', 'projects'],
    ['What are the key skills?', 'skills'],
    ['What degrees does Cheryl have?', 'education'],
    ['Which certifications does she have?', 'certifications'],
  ])('"%s" is about %s', (question, category) => {
    expect(findCategory(question)).toBe(category);
  });

  it.each([
    'What did Cheryl do at VitalConnect?',
    'What experience does she have with React?',
    'Does she have work experience in Go?',
    'How many years of experience does she have?',
    'What was her role there?',
    'What is her current job?',
    'What has she worked on recently?',
    'What is current?',
    'What are her skills and projects?',
    'How does this work?',
    'Tell me more',
    '',
  ])('"%s" is not about a whole category', question => {
    expect(findCategory(question)).toBeNull();
  });
});

describe('searchByCategory', () => {
  const load = (file: string) =>
    parseResumeXml(fs.readFileSync(path.join(process.cwd(), file), 'utf-8'));
  const sections = load('tests/fixtures/resume.xml');

  it('lists every job, newest first, with only its dates', () => {
    const results = searchByCategory('Summarize Work Experience', sections);
    expect(results.map(r => [r.item.title, r.detail])).toEqual([
      ['Experience: Globex — Developer', 'Jan 2026 – Present'],
      ['Experience: Acme Health, Inc. — Senior Engineer', 'Aug 2018 – July 2025'],
    ]);
  });

  it('keeps the content for other categories', () => {
    const [skills] = searchByCategory('What are the key skills?', sections);
    expect(skills.detail).toBe('Go, TypeScript');
  });

  it('returns nothing for a specific question', () => {
    expect(searchByCategory('What did Sam do at Acme?', sections)).toEqual([]);
  });

  it('finds dates for every job in the real resume', () => {
    const real = load('public/assets/docs/resume_template.xml');
    const results = searchByCategory('Summarize Work Experience', real);
    expect(results).toHaveLength(real.filter(s => s.section_key.startsWith('experience.')).length);
    expect(results.filter(r => !r.detail).map(r => r.item.title)).toEqual([]);
  });
});
