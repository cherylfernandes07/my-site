// lib/keywords.ts
// Splits text into search words. Used both when saving resume sections and when
// searching them, so the two always agree on which words count.

// Common 2-3 letter words that say nothing about the topic. Other short words
// are kept, because many are real names: Go, EY, AI, AWS, SQL.
const SHORT_STOPWORDS = new Set([
  'all', 'am', 'an', 'and', 'any', 'are', 'as', 'at', 'be', 'but', 'by',
  'can', 'did', 'do', 'for', 'get', 'got', 'had', 'has', 'he', 'her', 'him', 'his',
  'how', 'if', 'im', 'in', 'is', 'it', 'its', 'let', 'may', 'me', 'my', 'no', 'nor',
  'not', 'of', 'off', 'oh', 'ok', 'on', 'or', 'our', 'out', 'own', 'per', 'she', 'so',
  'the', 'to', 'too', 'up', 'us', 'use', 'via', 'was', 'we', 'who', 'why', 'yes',
  'yet', 'you',
]);

export function toSearchWords(text: string): string[] {
  return [...new Set(
    text
      .toLowerCase()
      .replace(/[^\w\s]/g, '')
      .split(/\s+/)
      .filter(w => w.length > 1 && !SHORT_STOPWORDS.has(w))
  )];
}
