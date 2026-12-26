// scripts/seed-xml.ts
// One-time (and re-runnable) seed script for your XML resume.
// Safe to run multiple times — uses upsert so no duplicates.
//
// Usage:
//   npm run seed
//   npm run seed -- path/to/resume.xml
//
// Requires DATABASE_URL in .env.development.local.

import fs from 'fs';
import path from 'path';
import { sql, upsertSection, markSourceSynced } from '../lib/db';
import { parseResumeXml, type ResumeSection } from '../lib/resume-parser';


// ─────────────────────────────────────────
// Config
// ─────────────────────────────────────────

// Default path — adjust to wherever your XML file lives
const DEFAULT_XML_PATH = path.join(process.cwd(), 'public', 'assets', 'docs', 'resume_template.xml');

const SOURCE_SLUG = 'xml';

async function ensureTokenUsageSchema() {
  await sql`
    CREATE TABLE IF NOT EXISTS token_usage_log (
      id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
      user_id TEXT NOT NULL DEFAULT 'default',
      total_tokens INT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
    )
  `;

  await sql`
    CREATE INDEX IF NOT EXISTS idx_token_usage_log_user_created_at
      ON token_usage_log(user_id, created_at)
  `;
}

async function deleteObsoleteXmlSections(currentSectionKeys: string[]) {
  await sql`
    DELETE FROM content_sections cs
    WHERE cs.source_id = (
      SELECT id FROM sources WHERE slug = ${SOURCE_SLUG}
    )
    AND NOT (cs.section_key = ANY(${currentSectionKeys}::TEXT[]))
  `;
}


// ─────────────────────────────────────────
// Main
// ─────────────────────────────────────────

async function main() {
  console.log('🧱  Ensuring token usage schema...');
  await ensureTokenUsageSchema();

  const xmlPath = process.argv[2]
    ? path.resolve(process.argv[2])
    : DEFAULT_XML_PATH;

  if (!fs.existsSync(xmlPath)) {
    console.error(`❌  XML file not found: ${xmlPath}`);
    console.error(`    Pass a path: npm run seed -- path/to/resume.xml`);
    process.exit(1);
  }

  console.log(`📄  Reading ${xmlPath}`);
  const xmlContent = fs.readFileSync(xmlPath, 'utf-8');

  console.log('🔍  Parsing XML...');
  let sections: ResumeSection[];
  try {
    sections = parseResumeXml(xmlContent);
  } catch (err) {
    console.error('❌  Failed to parse XML:', err);
    process.exit(1);
  }

  if (sections.length === 0) {
    console.warn('⚠️   No sections extracted. Check your XML structure and the parseResumeXml function.');
    process.exit(1);
  }

  console.log(`✅  Extracted ${sections.length} sections:`);
  sections.forEach(s => console.log(`    • ${s.section_key} (${s.keywords.length} keywords)`));

  const currentSectionKeys = sections.map(section => section.section_key);

  console.log('\n🧹  Removing obsolete XML sections...');
  await deleteObsoleteXmlSections(currentSectionKeys);
  console.log('    Obsolete XML sections removed. ✓');

  console.log('\n⬆️   Upserting into Neon...');
  let inserted = 0;
  for (const section of sections) {
    try {
      await upsertSection(
        SOURCE_SLUG,
        section.section_key,
        section.title,
        section.content,
        section.keywords
      );
      inserted++;
    } catch (err) {
      console.error(`    ❌ Failed to upsert ${section.section_key}:`, err);
    }
  }

  const failed = sections.length - inserted;
  console.log(`\n${failed === 0 ? '✅' : '⚠️ '}  ${inserted}/${sections.length} sections upserted.`);

  if (failed === 0) {
    await markSourceSynced(SOURCE_SLUG);
    console.log(`    Source '${SOURCE_SLUG}' marked as synced.`);
  }

  // Clear every cached answer, not just those that used this source: new resume
  // content can change answers that were built from other sources. This runs even
  // if some upserts failed, because the content has already partly changed.
  console.log('\n🗑️   Clearing all cached answers...');
  let cacheCleared = false;
  try {
    await sql`DELETE FROM query_cache`;
    cacheCleared = true;
    console.log('    Cache cleared. ✓');
  } catch (err) {
    console.error('    ❌ Cache clear failed:', err);
  }

  if (failed > 0 || !cacheCleared) {
    const problems = [
      failed > 0 && `${failed} section(s) failed to upsert`,
      !cacheCleared && 'the cache was not cleared, so old answers may still be served',
    ].filter(Boolean).join('; ');
    console.error(`\n❌  Seed incomplete: ${problems}. Fix the error above and run the seed again.`);
    process.exit(1);
  }

  console.log('\n🎉  Done.');
}

main().catch(err => {
  console.error('Unhandled error:', err);
  process.exit(1);
});