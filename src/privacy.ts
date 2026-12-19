// Privacy helpers.
//
// Transcripts routinely contain email addresses, phone numbers, and
// meeting links that do not belong in a shared summary. Redaction runs
// over every rendered summary and draft by default. The ledger keeps
// citations as line numbers plus short excerpts, and excerpts pass
// through the same redaction before display.
//
// Nothing in this package makes a network call, writes outside a path
// the caller chose, or sends a draft. See docs/privacy.md.

const EMAIL_RE = /[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}/g;
// North American style numbers with separators, plus international
// numbers starting with a plus and country code.
const PHONE_RE =
  /(?:\+\d{1,3}[\s.-]?)?(?:\(\d{3}\)|\d{3})[\s.-]\d{3}[\s.-]\d{4}\b/g;
const URL_RE = /https?:\/\/[^\s)]+/g;

export function redact(text: string): string {
  return text
    .replace(EMAIL_RE, "[email redacted]")
    .replace(PHONE_RE, "[phone redacted]")
    .replace(URL_RE, "[link redacted]");
}

export function containsContactDetail(text: string): boolean {
  EMAIL_RE.lastIndex = 0;
  PHONE_RE.lastIndex = 0;
  return EMAIL_RE.test(text) || PHONE_RE.test(text);
}
