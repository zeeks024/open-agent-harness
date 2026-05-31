const NIBBLE_STR = "ZPMQVRWSNKTXJBYH"

const HASHLINE_DICT: string[] = []
for (let i = 0; i < NIBBLE_STR.length; i++) {
  for (let j = 0; j < NIBBLE_STR.length; j++) {
    HASHLINE_DICT.push(NIBBLE_STR[i] + NIBBLE_STR[j])
  }
}

export const HASHLINE_REF_PATTERN = /^([0-9]+)#([ZPMQVRWSNKTXJBYH]{2})$/
export const HASHLINE_OUTPUT_PATTERN = /^([0-9]+)#([ZPMQVRWSNKTXJBYH]{2})\|(.*)$/

function hashXxh32(input: string, seed: number): number {
  const PRIME32_1 = 2654435761
  const PRIME32_2 = 2246822519
  const PRIME32_3 = 3266489917
  const PRIME32_4 = 668265263
  const PRIME32_5 = 374761393

  let h32 = seed + PRIME32_5

  const len = input.length
  let i = 0

  while (i + 4 <= len) {
    const chunk =
      (input.charCodeAt(i) & 0xff) |
      ((input.charCodeAt(i + 1) & 0xff) << 8) |
      ((input.charCodeAt(i + 2) & 0xff) << 16) |
      ((input.charCodeAt(i + 3) & 0xff) << 24)
    h32 = (h32 + (chunk * PRIME32_3) >>> 0) * PRIME32_1 >>> 0
    h32 = (h32 << 17 | h32 >>> 15) * PRIME32_4 >>> 0
    i += 4
  }

  h32 += len

  while (i < len) {
    h32 = (h32 + (input.charCodeAt(i) * PRIME32_5) >>> 0) * PRIME32_1 >>> 0
    h32 = (h32 << 11 | h32 >>> 21) * PRIME32_1 >>> 0
    i++
  }

  h32 ^= h32 >>> 15
  h32 = (h32 * PRIME32_2) >>> 0
  h32 ^= h32 >>> 13
  h32 = (h32 * PRIME32_3) >>> 0
  h32 ^= h32 >>> 16

  return h32 >>> 0
}

function normalizeLine(line: string): string {
  return line.replace(/\r$/, "").replace(/\s+$/, "")
}

function computeSeed(line: string, lineNumber: number): number {
  return /[a-zA-Z0-9]/.test(line) ? 0 : lineNumber
}

function computeHash(line: string, lineNumber: number): string {
  const normalized = normalizeLine(line)
  const seed = computeSeed(normalized, lineNumber)
  const hash = hashXxh32(normalized, seed)
  return HASHLINE_DICT[hash % 256]
}

function computeLegacyHash(line: string, lineNumber: number): string {
  const stripped = line.replace(/\s+/g, "")
  const seed = /[a-zA-Z0-9]/.test(stripped) ? 0 : lineNumber
  const hash = hashXxh32(stripped, seed)
  return HASHLINE_DICT[hash % 256]
}

export function hashLine(line: string, lineNumber: number): string {
  return `${lineNumber}#${computeHash(line, lineNumber)}|${line}`
}

export function parseLineRef(ref: string): { lineNumber: number; hash: string } | null {
  const m = HASHLINE_REF_PATTERN.exec(ref)
  if (!m) return null
  return { lineNumber: parseInt(m[1], 10), hash: m[2] }
}

export function parseHashlineOutput(line: string): { lineNumber: number; hash: string; content: string } | null {
  const m = HASHLINE_OUTPUT_PATTERN.exec(line)
  if (!m) return null
  return { lineNumber: parseInt(m[1], 10), hash: m[2], content: m[3] }
}

export function validateLineRef(content: string, lineNumber: number, hash: string): boolean {
  const lines = content.split("\n")
  if (lineNumber < 1 || lineNumber > lines.length) return false
  const actual = computeHash(lines[lineNumber - 1], lineNumber)
  return actual === hash
}

export interface HashlineMismatchError {
  type: "hashline_mismatch"
  ref: string
  expected: string
  actual: string
  lineNumber: number
  context: string[]
  suggested: string
}

export function validateLineRefs(
  content: string,
  refs: Array<{ ref: string; lineNumber: number; hash: string }>
): { valid: true } | { valid: false; errors: HashlineMismatchError[] } {
  const errors: HashlineMismatchError[] = []
  const lines = content.split("\n")

  for (const { ref, lineNumber, hash } of refs) {
    if (lineNumber < 1 || lineNumber > lines.length) {
      errors.push({
        type: "hashline_mismatch",
        ref,
        expected: hash,
        actual: "N/A",
        lineNumber,
        context: [],
        suggested: `Line ${lineNumber} does not exist (file has ${lines.length} lines)`,
      })
      continue
    }

    const actualHash = computeHash(lines[lineNumber - 1], lineNumber)
    if (actualHash !== hash) {
      const start = Math.max(0, lineNumber - 3)
      const end = Math.min(lines.length, lineNumber + 2)
      const context = lines.slice(start, end).map((l, i) =>
        hashLine(l, start + i + 1)
      )

      errors.push({
        type: "hashline_mismatch",
        ref,
        expected: hash,
        actual: actualHash,
        lineNumber,
        context,
        suggested: `${lineNumber}#${actualHash}`,
      })
    }
  }

  return errors.length > 0 ? { valid: false, errors } : { valid: true }
}

export type EditOp = "replace" | "append" | "prepend"

export interface HashlineEdit {
  op: EditOp
  pos: { lineNumber: number; hash: string }
  end?: { lineNumber: number; hash: string }
  lines: string[]
}

export interface HashlineReport {
  applied: number
  noop: number
  deduped: number
  newLineCount: number
}

export function dedupeEdits(edits: HashlineEdit[]): HashlineEdit[] {
  const seen = new Set<string>()
  const result: HashlineEdit[] = []
  let deduped = 0

  for (const edit of edits) {
    const key = `${edit.op}:${edit.pos.lineNumber}:${edit.end?.lineNumber ?? ""}:${edit.lines.join("\n")}`
    if (seen.has(key)) {
      deduped++
    } else {
      seen.add(key)
      result.push(edit)
    }
  }

  return result
}

const OP_PRECEDENCE: Record<EditOp, number> = { replace: 0, prepend: 1, append: 2 }

export function sortEdits(edits: HashlineEdit[]): HashlineEdit[] {
  return [...edits].sort((a, b) => {
    if (b.pos.lineNumber !== a.pos.lineNumber) {
      return b.pos.lineNumber - a.pos.lineNumber
    }
    return OP_PRECEDENCE[a.op] - OP_PRECEDENCE[b.op]
  })
}

export function checkOverlaps(edits: HashlineEdit[]): { start: number; end: number }[] {
  const ranges = edits
    .filter((e) => e.op === "replace")
    .map((e) => ({ start: e.pos.lineNumber, end: e.end?.lineNumber ?? e.pos.lineNumber }))
    .sort((a, b) => a.start - b.start)

  const overlaps: { start: number; end: number }[] = []
  for (let i = 1; i < ranges.length; i++) {
    if (ranges[i].start <= ranges[i - 1].end) {
      overlaps.push({
        start: ranges[i].start,
        end: Math.max(ranges[i].end, ranges[i - 1].end),
      })
    }
  }
  return overlaps
}

export function applyEdits(content: string, edits: HashlineEdit[]): { newContent: string; report: HashlineReport } {
  const deduped = dedupeEdits(edits)
  const sorted = sortEdits(deduped)

  let lines = content.split("\n")
  let applied = 0
  let noop = 0

  for (const edit of sorted) {
    const { lineNumber } = edit.pos

    if (edit.op === "replace") {
      const endLine = edit.end?.lineNumber ?? lineNumber
      if (lineNumber < 1 || endLine > lines.length) {
        noop++
        continue
      }
      const before = lines.slice(0, lineNumber - 1)
      const after = lines.slice(endLine)
      lines = [...before, ...edit.lines, ...after]
      applied++
    } else if (edit.op === "append") {
      if (lineNumber <= 0 || lineNumber > lines.length) {
        lines = [...lines, ...edit.lines]
      } else {
        const before = lines.slice(0, lineNumber)
        const after = lines.slice(lineNumber)
        lines = [...before, ...edit.lines, ...after]
      }
      applied++
    } else if (edit.op === "prepend") {
      if (lineNumber < 1 || lineNumber > lines.length) {
        lines = [...edit.lines, ...lines]
      } else {
        const before = lines.slice(0, lineNumber - 1)
        const after = lines.slice(lineNumber - 1)
        lines = [...before, ...edit.lines, ...after]
      }
      applied++
    }
  }

  return {
    newContent: lines.join("\n"),
    report: {
      applied,
      noop,
      deduped: edits.length - deduped.length,
      newLineCount: lines.length,
    },
  }
}

export interface HashlineResult {
  success: boolean
  newContent?: string
  report?: HashlineReport
  errors?: HashlineMismatchError[]
  overlaps?: Array<{ start: number; end: number }>
}

export function processHashlineEdits(
  content: string,
  edits: HashlineEdit[]
): HashlineResult {
  const refs = edits.flatMap((e) => {
    const result: Array<{ ref: string; lineNumber: number; hash: string }> = []
    result.push({ ref: `${e.pos.lineNumber}#${e.pos.hash}`, lineNumber: e.pos.lineNumber, hash: e.pos.hash })
    if (e.end) {
      result.push({ ref: `${e.end.lineNumber}#${e.end.hash}`, lineNumber: e.end.lineNumber, hash: e.end.hash })
    }
    return result
  })

  const validation = validateLineRefs(content, refs)
  if (!validation.valid) {
    return { success: false, errors: validation.errors }
  }

  const overlaps = checkOverlaps(edits)
  if (overlaps.length > 0) {
    return { success: false, overlaps }
  }

  const { newContent, report } = applyEdits(content, edits)
  return { success: true, newContent, report }
}

export { computeHash, computeLegacyHash }
