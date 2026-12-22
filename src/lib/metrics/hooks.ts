/** Deterministic hook checks on a post's opening line. A rough, explainable proxy for hook strength. */
const WEAK_OPENERS = /^(we('re| are)? (excited|thrilled|happy|proud|pleased)|excited to|thrilled to|happy to|proud to|pleased to|gm\b|gn\b|big news|announcing|introducing|reminder|new blog|check out|📢|🚨\s*$)/i;

export function openingLine(text: string): string {
  return (text.split(/\n/).find((l) => l.trim()) ?? "").trim();
}

/** Passes when the first line is short, specific (a number, a question, or a claim) and not a stock opener, @-mention or bare link. */
export function passesHook(text: string): boolean {
  const line = openingLine(text);
  if (line.length < 12 || line.length > 120) return false;
  if (/^(@\w|https?:\/\/)/i.test(line)) return false;
  if (WEAK_OPENERS.test(line)) return false;
  const specific = /\d/.test(line) || /\?/.test(line) || /^(how|why|what|the|most|stop|don't|nobody|everyone|\w+ is|\w+ are)\b/i.test(line);
  return specific;
}
