import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { parseResumeXml } from '@/lib/resume-parser';

const read = (file: string) => fs.readFileSync(path.join(process.cwd(), file), 'utf-8');
const count = (xml: string, tag: string) =>
  (xml.replace(/<!--[\s\S]*?-->/g, '').match(new RegExp(`<${tag}[\\s>]`, 'g')) ?? []).length;

describe('parseResumeXml with the test resume', () => {
  const sections = parseResumeXml(read('tests/fixtures/resume.xml'));
  const byKey = (key: string) => {
    const section = sections.find(s => s.section_key === key);
    if (!section) throw new Error(`No section "${key}"`);
    return section;
  };

  it('creates one section for each part of the resume', () => {
    expect(sections.map(s => s.section_key)).toEqual([
      'contact',
      'summary',
      'skills.languages',
      'skills.cloud_devops',
      'experience.acme_health_inc_',
      'experience.globex',
      'experience_overview',
      'education.state_university',
      'certifications',
      'project.trip_planner',
      'other.awards_community',
    ]);
  });

  it('keeps the role, dates and every highlight for a job', () => {
    const job = byKey('experience.acme_health_inc_');
    expect(job.title).toBe('Experience: Acme Health, Inc. — Senior Engineer');
    expect(job.content).toContain('Dates: Aug 2018 – July 2025');
    expect(job.content).toContain('- Led a patient monitoring redesign.');
    expect(job.content).toContain('- Shipped Angular components.');
  });

  it('lists every job in one overview section', () => {
    expect(byKey('experience_overview').content).toBe(
      [
        'Work history: every company and job (2 total)',
        '- Acme Health, Inc.: Senior Engineer, Aug 2018 – July 2025, Redwood City, CA',
        '- Globex: Developer, Jan 2026 – Present',
      ].join('\n')
    );
  });

  it('shows a job with no end date as Present', () => {
    expect(byKey('experience.globex').content).toContain('Dates: Jan 2026 – Present');
  });

  it('keeps skills, certification grades and project links', () => {
    expect(byKey('skills.languages').content).toBe('Go, TypeScript');
    expect(byKey('certifications').content).toBe('Cloud Basics · Issuer: Example Org · Grade: 95%');
    expect(byKey('project.trip_planner').content).toContain('Link: https://example.com/trip');
  });

  it('returns no sections for an empty resume', () => {
    expect(parseResumeXml('<resume></resume>')).toEqual([]);
  });

  it('keeps the location of a job', () => {
    expect(byKey('experience.acme_health_inc_').content).toContain('Redwood City, CA');
  });

  it('labels education so questions about degrees can find it', () => {
    const school = byKey('education.state_university');
    expect(school.content).toBe('Education\nDegree: BS Computer Science\nSchool: State University');
    expect(school.keywords).toEqual(expect.arrayContaining(['education', 'degree', 'studied']));
  });

  it('keeps short skill names such as Go as keywords', () => {
    expect(byKey('skills.languages').keywords).toContain('go');
  });
});

// General rules only, so ordinary resume edits don't break these.
describe('parseResumeXml with the real resume', () => {
  const xml = read('public/assets/docs/resume_template.xml');
  const sections = parseResumeXml(xml);

  it('gives every section a unique key, so none overwrites another', () => {
    const keys = sections.map(s => s.section_key);
    expect(keys.filter((key, i) => keys.indexOf(key) !== i)).toEqual([]);
  });

  it.each([
    ['job', 'experience.'],
    ['project', 'project.'],
    ['degree', 'education.'],
  ])('creates a section for every <%s>', (tag, prefix) => {
    const found = sections.filter(s => s.section_key.startsWith(prefix));
    expect(found).toHaveLength(count(xml, tag));
    expect(found.length).toBeGreaterThan(0);
  });

  it('lists every job in the overview', () => {
    const overview = sections.find(s => s.section_key === 'experience_overview');
    expect(overview?.content.match(/^- /gm)).toHaveLength(count(xml, 'job'));
  });

  it('has a title and content in every section', () => {
    const empty = sections.filter(s => !s.title.trim() || !s.content.trim());
    expect(empty.map(s => s.section_key)).toEqual([]);
  });
});
