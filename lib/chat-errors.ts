// lib/chat-errors.ts
// Decides what the chat shows when an answer fails.

/** Gemini's quota has run out, so trying again won't help for now. */
export function isRateLimitError(error: unknown): boolean {
  const e = error as { status?: number; message?: string; errorText?: string } | undefined;
  const text = `${e?.message ?? ''} ${e?.errorText ?? ''}`.toLowerCase();

  return (
    e?.status === 429 ||
    /\b429\b|quota|resource.exhausted|rate limit/.test(text)
  );
}

/** The message to show, and whether asking again could work. */
export function getChatError(error: Error): { text: string; canRetry: boolean } {
  // The API explains questions it can't answer as {"error": "..."}
  try {
    const body = JSON.parse(error.message);
    if (typeof body?.error === 'string') return { text: body.error, canRetry: false };
  } catch {
    // Not from our API: a Gemini or network failure
  }
  return { text: "Sorry, I couldn't get an answer. Please try again.", canRetry: true };
}
