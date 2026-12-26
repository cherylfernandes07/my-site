import { describe, expect, it } from 'vitest';
import { getChatError, isRateLimitError } from '@/lib/chat-errors';

describe('isRateLimitError', () => {
  it.each([
    'You exceeded your current quota, please check your plan and billing details.',
    'Failed after 3 attempts. Last error: You exceeded your current quota',
    'RESOURCE_EXHAUSTED',
    'Request failed with status 429',
  ])('recognises "%s"', message => {
    expect(isRateLimitError(new Error(message))).toBe(true);
  });

  it.each([
    'Failed after 3 attempts. Last error: The model is overloaded.',
    'API key not valid. Please pass a valid API key.',
    'Failed to fetch',
  ])('does not blame the quota for "%s"', message => {
    expect(isRateLimitError(new Error(message))).toBe(false);
  });
});

describe('getChatError', () => {
  it('offers a retry without showing technical details', () => {
    expect(getChatError(new Error('API key not valid. Please pass a valid API key.'))).toEqual({
      text: "Sorry, I couldn't get an answer. Please try again.",
      canRetry: true,
    });
  });

  it('shows the reason, with no retry, when the API turns a question down', () => {
    const error = new Error('{"error":"I cannot help with that topic for security reasons."}');
    expect(getChatError(error)).toEqual({
      text: 'I cannot help with that topic for security reasons.',
      canRetry: false,
    });
  });
});
