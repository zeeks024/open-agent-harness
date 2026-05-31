export const NIBBLE_STR = "ZPMQVRWSNKTXJBYH";

export const HASHLINE_DICT: string[] = (() => {
  const dict: string[] = new Array(256);
  for (let i = 0; i < 256; i++) {
    const hi = Math.floor(i / 16);
    const lo = i % 16;
    dict[i] = NIBBLE_STR[hi] + NIBBLE_STR[lo];
  }
  return dict;
})();

export const HASHLINE_REF_PATTERN = /^([0-9]+)#([ZPMQVRWSNKTXJBYH]{2})$/;
export const HASHLINE_OUTPUT_PATTERN = /^([0-9]+)#([ZPMQVRWSNKTXJBYH]{2})\|(.*)$/;

function hashLine(line: string, seed: number): number {
  let h = seed >>> 0;
  for (let i = 0; i < line.length; i++) {
    const c = line.charCodeAt(i);
    h = Math.imul(h ^ c, 0x5bd1e995);
    h ^= h >>> 15;
    h = Math.imul(h, 0x5bd1e995);
  }
  h ^= h >>> 13;
  h = Math.imul(h, 0xc4ceb9fe1a85ec53 & 0xffffffff);
  h ^= h >>> 16;
  return h >>> 0;
}

function normalizeLine(line: string): string {
  return line.replace(/\r/g, "").trimEnd();
}

export function computeHash(line: string, lineNumber: number): string {
  const normalized = normalizeLine(line);
  const hasAlnum = /[a-zA-Z0-9]/.test(normalized);
  const seed = hasAlnum ? 0 : lineNumber;
  const hashValue = hashLine(normalized, seed);
  return HASHLINE_DICT[hashValue % 256];
}

export function computeLegacyHash(line: string, lineNumber: number): string {
  const stripped = normalizeLine(line).replace(/\s+/g, "");
  const hasAlnum = /[a-zA-Z0-9]/.test(stripped);
  const seed = hasAlnum ? 0 : lineNumber;
  const hashValue = hashLine(stripped, seed);
  return HASHLINE_DICT[hashValue % 256];
}

export interface LineRef {
  lineNumber: number;
  hash: string;
}

export function parseLineRef(ref: string): LineRef | null {
  const match = ref.match(HASHLINE_REF_PATTERN);
  if (!match) return null;
  return { lineNumber: parseInt(match[1], 10), hash: match[2] };
}

export function formatLineRef(lineNumber: number, hash: string): string {
  return `${lineNumber}#${hash}`;
}

export function formatHashline(lineNumber: number, hash: string, content: string): string {
  return `${lineNumber}#${hash}|${content}`;
}

export interface HashlineMismatchInfo {
  ref: LineRef;
  actualHash: string;
  actualContent: string | null;
  contextBefore: string[];
  contextAfter: string[];
  suggestedRef: string | null;
}

export class HashlineMismatchError extends Error {
  constructor(readonly mismatches: HashlineMismatchInfo[]) {
    const details = mismatches.map((m) => {
      const expected = formatLineRef(m.ref.lineNumber, m.ref.hash);
      const actual = m.actualContent
        ? formatLineRef(m.ref.lineNumber, m.actualHash)
        : "line does not exist";
      return `  ${expected} → ${actual}`;
    }).join("\n");
    super(`Hashline validation failed:\n${details}`);
    this.name = "HashlineMismatchError";
  }
}

export function validateLineRefs(refs: LineRef[], lines: string[], contextLines = 2): void {
  const mismatches: HashlineMismatchInfo[] = [];

  for (const ref of refs) {
    const idx = ref.lineNumber - 1;

    if (idx < 0 || idx >= lines.length) {
      const start = Math.max(0, idx - contextLines);
      const end = Math.min(lines.length, idx + contextLines + 1);
      mismatches.push({
        ref, actualHash: "", actualContent: null,
        contextBefore: lines.slice(start, Math.max(0, idx)).map((l, i) =>
          formatHashline(start + i + 1, computeHash(l, start + i + 1), l)),
        contextAfter: lines.slice(Math.min(idx, lines.length), end).map((l, i) =>
          formatHashline(Math.min(idx, lines.length) + i + 1, computeHash(l, Math.min(idx, lines.length) + i + 1), l)),
        suggestedRef: null,
      });
      continue;
    }

    const actualContent = lines[idx];
    const actualHash = computeHash(actualContent, ref.lineNumber);

    if (actualHash !== ref.hash) {
      const start = Math.max(0, idx - contextLines);
      const end = Math.min(lines.length, idx + contextLines + 1);
      mismatches.push({
        ref, actualHash, actualContent,
        contextBefore: lines.slice(start, idx).map((l, i) =>
          formatHashline(start + i + 1, computeHash(l, start + i + 1), l)),
        contextAfter: lines.slice(idx + 1, end).map((l, i) =>
          formatHashline(idx + 1 + i + 1, computeHash(l, idx + 1 + i + 1), l)),
        suggestedRef: formatLineRef(ref.lineNumber, actualHash),
      });
    }
  }

  if (mismatches.length > 0) throw new HashlineMismatchError(mismatches);
}

export type EditOp = "replace" | "append" | "prepend";

export interface BaseEdit { op: EditOp; pos: string; lines: string[] }
export interface ReplaceEdit extends BaseEdit { op: "replace"; end?: string }
export interface AppendEdit extends BaseEdit { op: "append" }
export interface PrependEdit extends BaseEdit { op: "prepend" }
export type HashlineEdit = ReplaceEdit | AppendEdit | PrependEdit;

export interface EditReport { applied: number; noop: number; deduped: number }
export interface EditResult { newContent: string; report: EditReport; annotatedLines: string[] }

export function parseEdits(input: string): HashlineEdit[] {
  const edits: HashlineEdit[] = [];
  for (const raw of input.split("\n")) {
    const line = raw.trim();
    if (!line) continue;

    const compact = line.match(HASHLINE_OUTPUT_PATTERN);
    if (compact) {
      edits.push({ op: "replace", pos: formatLineRef(parseInt(compact[1], 10), compact[2]), lines: [compact[3]] });
      continue;
    }

    const repl = line.match(/^replace\s+(\d+)#([ZPMQVRWSNKTXJBYH]{2})(?:\.\.(\d+)#([ZPMQVRWSNKTXJBYH]{2}))?\s+with\s+(.+)$/i);
    if (repl) {
      edits.push({
        op: "replace",
        pos: formatLineRef(parseInt(repl[1], 10), repl[2]),
        end: repl[3] && repl[4] ? formatLineRef(parseInt(repl[3], 10), repl[4]) : undefined,
        lines: [repl[5].replace(/^["']|["']$/g, "")],
      });
      continue;
    }

    const app = line.match(/^append\s+(?:after\s+)?(\d+)#([ZPMQVRWSNKTXJBYH]{2})\s+with\s+(.+)$/i);
    if (app) {
      edits.push({ op: "append", pos: formatLineRef(parseInt(app[1], 10), app[2]), lines: [app[3].replace(/^["']|["']$/g, "")] });
      continue;
    }

    const prep = line.match(/^prepend\s+(?:before\s+)?(\d+)#([ZPMQVRWSNKTXJBYH]{2})\s+with\s+(.+)$/i);
    if (prep) {
      edits.push({ op: "prepend", pos: formatLineRef(parseInt(prep[1], 10), prep[2]), lines: [prep[3].replace(/^["']|["']$/g, "")] });
    }
  }
  return edits;
}

function dedupeEdits(edits: HashlineEdit[]): HashlineEdit[] {
  const seen = new Set<string>();
  const result: HashlineEdit[] = [];
  for (let i = edits.length - 1; i >= 0; i--) {
    if (!seen.has(edits[i].pos)) {
      seen.add(edits[i].pos);
      result.unshift(edits[i]);
    }
  }
  return result;
}

function sortEdits(edits: HashlineEdit[]): HashlineEdit[] {
  const order: Record<EditOp, number> = { prepend: 0, replace: 1, append: 2 };
  return [...edits].sort((a, b) => {
    const ra = parseLineRef(a.pos)!, rb = parseLineRef(b.pos)!;
    if (ra.lineNumber !== rb.lineNumber) return rb.lineNumber - ra.lineNumber;
    return order[a.op] - order[b.op];
  });
}

export function applyEdits(content: string, edits: HashlineEdit[]): EditResult {
  const deduped = dedupeEdits(edits);
  const dedupCount = edits.length - deduped.length;
  const sorted = sortEdits(deduped);

  const allRefs: LineRef[] = [];
  for (const e of sorted) {
    const r = parseLineRef(e.pos);
    if (r) allRefs.push(r);
    if (e.op === "replace" && e.end) {
      const er = parseLineRef(e.end);
      if (er) allRefs.push(er);
    }
  }

  validateLineRefs(allRefs, content.split("\n"));

  let noop = 0;
  const working = content.split("\n");

  for (const edit of sorted) {
    const ref = parseLineRef(edit.pos)!;
    const idx = ref.lineNumber - 1;

    if (edit.op === "replace") {
      if (idx < 0 || idx >= working.length) { noop++; continue; }
      if (edit.end) {
        const endIdx = parseLineRef(edit.end)!.lineNumber - 1;
        if (endIdx < idx || endIdx >= working.length) { noop++; continue; }
        working.splice(idx, endIdx - idx + 1, ...edit.lines);
      } else {
        if (working[idx] === edit.lines[0] && edit.lines.length === 1) { noop++; }
        else { working.splice(idx, 1, ...edit.lines); }
      }
    } else if (edit.op === "append") {
      idx >= working.length ? working.push(...edit.lines) : working.splice(idx + 1, 0, ...edit.lines);
    } else if (edit.op === "prepend") {
      idx < 0 ? working.unshift(...edit.lines) : working.splice(idx, 0, ...edit.lines);
    }
  }

  const newContent = working.join("\n");
  return {
    newContent,
    annotatedLines: working.map((l, i) => formatHashline(i + 1, computeHash(l, i + 1), l)),
    report: { applied: sorted.length - noop, noop, deduped: dedupCount },
  };
}

export function annotateContent(content: string): string {
  return content.split("\n").map((l, i) => formatHashline(i + 1, computeHash(l, i + 1), l)).join("\n");
}

export function getLineRef(content: string, lineNumber: number): string | null {
  const lines = content.split("\n");
  const idx = lineNumber - 1;
  return idx < 0 || idx >= lines.length ? null : formatLineRef(lineNumber, computeHash(lines[idx], lineNumber));
}
