// Line plugin module splits one reply into several LINE text bubbles at explicit markers.
import type { processLineMessage as processLineMessageFn } from "./markdown-to-line.js";

type LineMessageSegments = ReturnType<typeof processLineMessageFn>;

/**
 * A line containing only this marker ends one LINE message and starts the next.
 * It is an HTML comment so renderers that never split (web chat, logs) hide it.
 */
export const LINE_REPLY_SPLIT_MARKER = "<!--line-split-->";

const FENCE_PATTERN = /^\s{0,3}(`{3,}|~{3,})/;

function trimBlankEdgeLines(text: string): string {
  return text.replace(/^(?:[ \t]*\r?\n)+/, "").replace(/(?:\r?\n[ \t]*)+$/, "");
}

/**
 * Splits reply text at lines that contain only {@link LINE_REPLY_SPLIT_MARKER}.
 *
 * Markers inside fenced code blocks are literal content. Blank parts (leading,
 * trailing or consecutive markers) are dropped, so a marker never yields an
 * empty message. Text without a marker line is returned unchanged as one part.
 */
export function splitLineReplyText(text: string): string[] {
  if (!text.includes(LINE_REPLY_SPLIT_MARKER)) {
    return [text];
  }
  const lines = text.split("\n");
  const parts: string[] = [];
  let current: string[] = [];
  let openFence: string | undefined;
  let sawMarker = false;
  for (const line of lines) {
    const fence = FENCE_PATTERN.exec(line)?.[1];
    if (fence) {
      if (!openFence) {
        openFence = fence;
      } else if (fence[0] === openFence[0] && fence.length >= openFence.length) {
        openFence = undefined;
      }
    }
    if (!openFence && line.trim() === LINE_REPLY_SPLIT_MARKER) {
      sawMarker = true;
      parts.push(current.join("\n"));
      current = [];
      continue;
    }
    current.push(line);
  }
  parts.push(current.join("\n"));
  if (!sawMarker) {
    return [text];
  }
  return parts.map(trimBlankEdgeLines).filter((part) => part.trim().length > 0);
}

/**
 * Converts reply text into LINE delivery segments, honoring split markers.
 *
 * Without a marker this is exactly `processLineMessage(text)`. With several
 * parts, each part is processed on its own (so tables/code still become Flex)
 * and the segments are concatenated in source order; each text segment is
 * chunked into its own message(s) by the caller, which is what turns one part
 * into one LINE bubble.
 */
export function processLineReplyText(
  text: string,
  processLineMessage: (text: string) => LineMessageSegments,
): LineMessageSegments {
  const parts = splitLineReplyText(text);
  if (parts.length === 1) {
    return processLineMessage(parts[0] ?? "");
  }
  return parts
    .flatMap((part) => processLineMessage(part))
    .filter((segment) => segment.type !== "text" || segment.text.trim().length > 0);
}
