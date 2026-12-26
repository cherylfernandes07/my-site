// lib/resume-parser.ts
// Turns the resume XML into the sections stored in content_sections.
// Kept separate from scripts/seed-xml.ts so it can be tested without a database.

import { XMLParser } from 'fast-xml-parser';
import { toSearchWords } from './keywords';

// ─────────────────────────────────────────
// XML → section chunks
//
// CUSTOMIZE THIS for your actual XML structure.
// The examples below assume a common resume XML shape.
// Each chunk becomes one row in content_sections.
// ─────────────────────────────────────────

export interface ResumeSection {
  section_key: string;
  title: string;
  content: string;
  keywords: string[];
}

function extractKeywords(text: string): string[] {
  return toSearchWords(text).slice(0, 50); // cap at 50 keywords per section
}

export function parseResumeXml(xmlContent: string): ResumeSection[] {
  const parser = new XMLParser({
    ignoreAttributes: false,
    attributeNamePrefix: '_',
    isArray: (name) => ['job', 'skill', 'category', 'degree', 'cert', 'project', 'item', 'bullet', 'area'].includes(name),
  });

  const doc = parser.parse(xmlContent);
  const resume = doc.resume ?? doc.cv ?? doc;
  const sections: ResumeSection[] = [];

  // ── Personal / Contact ───────────────────────────
  if (resume.personal) {
    const p = resume.personal;
    const content = [
      p.name        && `Name: ${p.name}`,
      p.title       && `Title: ${p.title}`,
      p.email       && `Email: ${p.email}`,
      p.phone       && `Phone: ${p.phone}`,
      p.location    && `Location: ${p.location}`,
      p.linkedin    && `LinkedIn: ${p.linkedin}`,
      p.website     && `Website: ${p.website}`,
      p.portfolio   && `Portfolio: ${p.portfolio}`,
    ].filter(Boolean).join('\n');

    sections.push({
      section_key: 'contact',
      title: 'Contact Information',
      content,
      keywords: extractKeywords(content),
    });
  }

  // ── Summary ──────────────────────────────────────
  if (resume.summary) {
    const content = String(resume.summary).trim();
    sections.push({
      section_key: 'summary',
      title: 'Professional Summary',
      content,
      keywords: extractKeywords(content),
    });
  }

  // ── Skills (grouped categories) ──────────────────
  // XML: <skills><category name="Technical"><skill>...</skill></category></skills>
  const categories: any[] = resume.skills?.category ?? [];
  categories.forEach((cat: any) => {
    const groupName = cat._name ?? cat.name ?? 'General';
    const rawSkills: any[] = cat.skill ?? [];
    const skills = rawSkills.map((s: any) =>
      typeof s === 'string' ? s : s['#text'] ?? s._ ?? JSON.stringify(s)
    );
    const content = skills.join(', ');
    sections.push({
      section_key: `skills.${groupName.toLowerCase().replace(/[\s&]+/g, '_')}`,
      title: `Skills: ${groupName}`,
      content,
      keywords: extractKeywords(`${groupName} ${content}`),
    });
  });

  // ── Work Experience ──────────────────────────────
  // XML: <experience><job><company>...</company><bullets><bullet>...</bullet></bullets></job></experience>
  const jobs: any[] = resume.experience?.job ?? [];
  jobs.forEach((job: any, i: number) => {
    const company = job.company ?? `Company ${i + 1}`;
    const role    = job.title ?? job.role ?? '';
    const start   = job.start ?? '';
    const end     = job.end   ?? 'Present';
    const dates   = [start, end].filter(Boolean).join(' – ');
    const location = job.location ?? '';
    const desc    = job.description ?? '';
    const bullets: string[] = job.bullets?.bullet ?? [];
    const content = [
      role     && `Role: ${role}`,
      dates    && `Dates: ${dates}`,
      location && `Location: ${location}`,
      desc     && `Summary: ${desc}`,
      bullets.length && `Highlights:\n${bullets.map(b => `- ${b}`).join('\n')}`,
    ].filter(Boolean).join('\n');

    sections.push({
      section_key: `experience.${company.toLowerCase().replace(/[\s,.()/]+/g, '_').replace(/_+/g, '_')}`,
      title: `Experience: ${[company, role].filter(Boolean).join(' — ')}`,
      content,
      keywords: extractKeywords(`${company} ${role} ${location} ${desc} ${bullets.join(' ')}`),
    });
  });

  // ── Work history overview ────────────────────────
  // One section listing every job. A search returns only a few sections, so
  // "list every company" can't be answered from the separate job sections.
  if (jobs.length > 0) {
    const content = [
      `Work history: every company and job (${jobs.length} total)`,
      ...jobs.map((job: any, i: number) => {
        const company = String(job.company ?? `Company ${i + 1}`).trim();
        const role    = job.title ?? job.role;
        const dates   = [job.start, job.end ?? 'Present'].filter(Boolean).join(' – ');
        const details = [role, dates, job.location].filter(Boolean).join(', ');
        return `- ${company}: ${details}`;
      }),
    ].join('\n');

    sections.push({
      section_key: 'experience_overview',
      title: 'Experience Overview: Work Experience and Job History',
      content,
      keywords: extractKeywords(
        'work worked working history experience career company companies employer employers employment job jobs role roles position positions'
      ),
    });
  }

  // ── Education ────────────────────────────────────
  // XML: <education><degree><school>...</school><credential>...</credential></degree></education>
  const degrees: any[] = resume.education?.degree ?? [];
  degrees.forEach((edu: any) => {
    const school     = edu.school ?? edu.institution ?? 'Unknown School';
    const credential = edu.credential ?? edu.degree ?? '';
    // Labelled, because the resume itself never says "degree" or "education"
    const content    = [
      'Education',
      credential && `Degree: ${credential}`,
      `School: ${school}`,
    ].filter(Boolean).join('\n');
    sections.push({
      section_key: `education.${school.toLowerCase().replace(/[\s,]+/g, '_')}`,
      title: `${credential} – ${school}`,
      content,
      keywords: extractKeywords(
        `${school} ${credential} education degree degrees school college university study studied graduate graduated`
      ),
    });
  });

  // ── Certifications ───────────────────────────────
  // XML: <certifications><cert><name>...</name><issuer>...</issuer><grade>...</grade></cert></certifications>
  const certs: any[] = resume.certifications?.cert ?? [];
  if (certs.length > 0) {
    const content = certs.map((c: any) =>
      [c.name, c.issuer && `Issuer: ${c.issuer}`, c.grade && `Grade: ${c.grade}`]
        .filter(Boolean).join(' · ')
    ).join('\n');
    sections.push({
      section_key: 'certifications',
      title: 'Certifications',
      content,
      keywords: extractKeywords(content),
    });
  }

  // ── Projects ─────────────────────────────────────
  // XML: <projects><project><name>...</name><description>...</description><link>...</link></project></projects>
  const projects: any[] = resume.projects?.project ?? [];
  projects.forEach((proj: any) => {
    const name    = proj.name ?? 'Project';
    const desc    = proj.description ?? '';
    const link    = proj.link ?? '';
    const content = [
      desc,
      link && `Link: ${link}`,
    ].filter(Boolean).join('\n');

    sections.push({
      section_key: `project.${name.toLowerCase().replace(/[\s&]+/g, '_')}`,
      title: `Project: ${name}`,
      content,
      keywords: extractKeywords(`${name} ${desc}`),
    });
  });  

  // ── Academic Work ────────────────────────────────
  // XML: <academic><area>...</area></academic>
  const areas: string[] = resume.academic?.area ?? [];
  if (areas.length > 0) {
    const content = areas.join(', ');
    sections.push({
      section_key: 'academic',
      title: 'Academic Work & Research Areas',
      content,
      keywords: extractKeywords(content),
    });
  }

  // ── Other (Hackathons & Volunteering) ────────────
  // XML: <other><category name="..."><item>...</item></category></other>
  const otherCats: any[] = resume.other?.category ?? [];
  otherCats.forEach((cat: any) => {
    const groupName = cat._name ?? cat.name ?? 'Other';
    const items: string[] = cat.item ?? [];
    const content = items.join('\n');
    sections.push({
      section_key: `other.${groupName.toLowerCase().replace(/[\s&]+/g, '_')}`,
      title: groupName,
      content,
      keywords: extractKeywords(`${groupName} ${content}`),
    });
  });

  return sections;
}
