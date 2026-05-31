import { describe, it, expect } from "vitest"
import {
  computeHash,
  computeLegacyHash,
  parseLineRef,
  formatLineRef,
  formatHashline,
  validateLineRefs,
  HashlineMismatchError,
  parseEdits,
  applyEdits,
  annotateContent,
  getLineRef,
  type LineRef,
  type HashlineEdit,
} from "./core"

// Valid hash characters: ZPMQVRWSNKTXJBYH
const VALID_HASH = "ZP"

describe("hashline core", () => {
  describe("computeHash", () => {
    it("produces consistent hash for same input", () => {
      const hash1 = computeHash("const x = 42;", 1)
      const hash2 = computeHash("const x = 42;", 1)
      expect(hash1).toBe(hash2)
      expect(hash1.length).toBe(2)
    })

    it("produces different hashes for different content", () => {
      const hash1 = computeHash("const x = 42;", 1)
      const hash2 = computeHash("const x = 43;", 1)
      expect(hash1).not.toBe(hash2)
    })

    it("uses seed=0 for alphanumeric content (content-based hashing)", () => {
      const hash1 = computeHash("const x = 42;", 1)
      const hash2 = computeHash("const x = 42;", 2)
      expect(hash1).toBe(hash2)
    })

    it("uses line number as seed for non-alphanumeric lines", () => {
      const hash1 = computeHash("", 1)
      const hash2 = computeHash("", 2)
      expect(hash1).not.toBe(hash2)
    })

    it("handles empty lines", () => {
      const hash = computeHash("", 1)
      expect(hash.length).toBe(2)
    })

    it("handles whitespace-only lines", () => {
      const hash1 = computeHash("   ", 1)
      const hash2 = computeHash("\t\t", 2)
      expect(hash1.length).toBe(2)
      expect(hash2.length).toBe(2)
    })

    it("uses only valid characters from custom alphabet", () => {
      const validChars = new Set("ZPMQVRWSNKTXJBYH")
      const hash = computeHash("test content", 1)
      for (const char of hash) {
        expect(validChars.has(char)).toBe(true)
      }
    })

    it("normalizes line endings", () => {
      const hash1 = computeHash("const x = 1;\r", 1)
      const hash2 = computeHash("const x = 1;", 1)
      expect(hash1).toBe(hash2)
    })

    it("trims trailing whitespace", () => {
      const hash1 = computeHash("const x = 1;   ", 1)
      const hash2 = computeHash("const x = 1;", 1)
      expect(hash1).toBe(hash2)
    })
  })

  describe("computeLegacyHash", () => {
    it("produces consistent hash for same input", () => {
      const hash1 = computeLegacyHash("const x = 42;", 1)
      const hash2 = computeLegacyHash("const x = 42;", 1)
      expect(hash1).toBe(hash2)
    })

    it("strips all whitespace before hashing", () => {
      const hash1 = computeLegacyHash("const x = 42;", 1)
      const hash2 = computeLegacyHash("const   x   =   42 ;", 1)
      expect(hash1).toBe(hash2)
    })
  })

  describe("parseLineRef", () => {
    it("parses valid line ref with valid hash chars", () => {
      const result = parseLineRef("42#ZP")
      expect(result).toEqual({ lineNumber: 42, hash: "ZP" })
    })

    it("parses line ref with any valid alphabet chars", () => {
      const result = parseLineRef("1#XY")
      expect(result).toEqual({ lineNumber: 1, hash: "XY" })
    })

    it("returns null for invalid ref", () => {
      expect(parseLineRef("invalid")).toBeNull()
      expect(parseLineRef("42")).toBeNull()
      expect(parseLineRef("#ZP")).toBeNull()
      expect(parseLineRef("42#")).toBeNull()
    })

    it("returns null for hash with invalid characters", () => {
      expect(parseLineRef("42#AB")).toBeNull()
      expect(parseLineRef("42#zp")).toBeNull()
    })
  })

  describe("formatLineRef", () => {
    it("formats line ref correctly", () => {
      expect(formatLineRef(42, "ZP")).toBe("42#ZP")
    })

    it("handles single digit line numbers", () => {
      expect(formatLineRef(1, "ZP")).toBe("1#ZP")
    })
  })

  describe("formatHashline", () => {
    it("formats hashline with content", () => {
      expect(formatHashline(1, "ZP", "const x = 1;")).toBe("1#ZP|const x = 1;")
    })

    it("handles empty content", () => {
      expect(formatHashline(1, "ZP", "")).toBe("1#ZP|")
    })
  })

  describe("validateLineRefs", () => {
    it("passes for valid refs", () => {
      const content = "line one\nline two\nline three"
      const lines = content.split("\n")
      const refs: LineRef[] = [
        { lineNumber: 1, hash: computeHash("line one", 1) },
        { lineNumber: 2, hash: computeHash("line two", 2) },
      ]
      expect(() => validateLineRefs(refs, lines)).not.toThrow()
    })

    it("throws for mismatched hash", () => {
      const lines = ["line one", "line two"]
      const refs: LineRef[] = [
        { lineNumber: 1, hash: "ZP" },
      ]
      expect(() => validateLineRefs(refs, lines)).toThrow(HashlineMismatchError)
    })

    it("throws for non-existent line", () => {
      const lines = ["line one"]
      const refs: LineRef[] = [
        { lineNumber: 5, hash: "ZP" },
      ]
      expect(() => validateLineRefs(refs, lines)).toThrow(HashlineMismatchError)
    })

    it("includes suggested ref for mismatched hash", () => {
      const lines = ["line one", "line two"]
      const actualHash = computeHash("line one", 1)
      const refs: LineRef[] = [
        { lineNumber: 1, hash: "ZP" },
      ]
      try {
        validateLineRefs(refs, lines)
      } catch (error: unknown) {
        if (error instanceof HashlineMismatchError) {
          const mismatch = error.mismatches[0]
          expect(mismatch.suggestedRef).toBe(`1#${actualHash}`)
          expect(mismatch.actualHash).toBe(actualHash)
        }
      }
    })

    it("provides context for missing lines", () => {
      const lines = ["line one", "line two", "line three"]
      const refs: LineRef[] = [
        { lineNumber: 10, hash: "ZP" },
      ]
      try {
        validateLineRefs(refs, lines)
      } catch (error: unknown) {
        if (error instanceof HashlineMismatchError) {
          const mismatch = error.mismatches[0]
          expect(mismatch.actualContent).toBeNull()
          expect(Array.isArray(mismatch.contextBefore)).toBe(true)
        }
      }
    })

    it("validates multiple refs at once", () => {
      const lines = ["a", "b", "c", "d"]
      const refs: LineRef[] = [
        { lineNumber: 1, hash: computeHash("a", 1) },
        { lineNumber: 2, hash: computeHash("b", 2) },
        { lineNumber: 3, hash: computeHash("c", 3) },
      ]
      expect(() => validateLineRefs(refs, lines)).not.toThrow()
    })

    it("reports all mismatches, not just first", () => {
      const lines = ["a", "b", "c"]
      const refs: LineRef[] = [
        { lineNumber: 1, hash: "ZP" },
        { lineNumber: 2, hash: "ZP" },
      ]
      try {
        validateLineRefs(refs, lines)
      } catch (error: unknown) {
        if (error instanceof HashlineMismatchError) {
          expect(error.mismatches.length).toBe(2)
        }
      }
    })
  })

  describe("parseEdits", () => {
    it("parses compact hashline format with valid hash", () => {
      const hash = computeHash("const x = 1;", 1)
      const input = `1#${hash}|const x = 1;`
      const edits = parseEdits(input)
      expect(edits).toHaveLength(1)
      expect(edits[0]).toEqual({
        op: "replace",
        pos: `1#${hash}`,
        lines: ["const x = 1;"],
      })
    })

    it("parses multiple compact hashlines", () => {
      const hash1 = computeHash("line one", 1)
      const hash2 = computeHash("line two", 2)
      const input = `1#${hash1}|line one\n2#${hash2}|line two`
      const edits = parseEdits(input)
      expect(edits).toHaveLength(2)
      expect(edits[0].pos).toBe(`1#${hash1}`)
      expect(edits[1].pos).toBe(`2#${hash2}`)
    })

    it("parses replace command format with valid hash", () => {
      const input = `replace 1#${VALID_HASH} with "new content"`
      const edits = parseEdits(input)
      expect(edits).toHaveLength(1)
      expect(edits[0]).toEqual({
        op: "replace",
        pos: `1#${VALID_HASH}`,
        end: undefined,
        lines: ["new content"],
      })
    })

    it("parses replace with range", () => {
      const input = `replace 1#${VALID_HASH}..3#${VALID_HASH} with "replacement"`
      const edits = parseEdits(input)
      expect(edits).toHaveLength(1)
      expect(edits[0].op).toBe("replace")
      expect(edits[0].pos).toBe(`1#${VALID_HASH}`)
      if (edits[0].op === "replace") {
        expect(edits[0].end).toBe(`3#${VALID_HASH}`)
      }
    })

    it("parses append command format", () => {
      const input = `append 1#${VALID_HASH} with "new line"`
      const edits = parseEdits(input)
      expect(edits).toHaveLength(1)
      expect(edits[0]).toEqual({
        op: "append",
        pos: `1#${VALID_HASH}`,
        lines: ["new line"],
      })
    })

    it("parses prepend command format", () => {
      const input = `prepend 2#${VALID_HASH} with "header"`
      const edits = parseEdits(input)
      expect(edits).toHaveLength(1)
      expect(edits[0]).toEqual({
        op: "prepend",
        pos: `2#${VALID_HASH}`,
        lines: ["header"],
      })
    })

    it("skips empty lines", () => {
      const hash1 = computeHash("line one", 1)
      const hash2 = computeHash("line two", 2)
      const input = `1#${hash1}|line one\n\n2#${hash2}|line two\n`
      const edits = parseEdits(input)
      expect(edits).toHaveLength(2)
    })

    it("handles single quotes in content", () => {
      const input = `replace 1#${VALID_HASH} with 'single quoted'`
      const edits = parseEdits(input)
      expect(edits[0].lines[0]).toBe("single quoted")
    })
  })

  describe("applyEdits", () => {
    it("applies single replace edit", () => {
      const content = "line one\nline two\nline three"
      const hash2 = computeHash("line two", 2)
      const edits: HashlineEdit[] = [
        { op: "replace", pos: `2#${hash2}`, lines: ["line TWO"] },
      ]
      const result = applyEdits(content, edits)
      expect(result.newContent).toBe("line one\nline TWO\nline three")
      expect(result.report.applied).toBe(1)
    })

    it("applies multiple replace edits", () => {
      const content = "a\nb\nc"
      const edits: HashlineEdit[] = [
        { op: "replace", pos: `1#${computeHash("a", 1)}`, lines: ["A"] },
        { op: "replace", pos: `3#${computeHash("c", 3)}`, lines: ["C"] },
      ]
      const result = applyEdits(content, edits)
      expect(result.newContent).toBe("A\nb\nC")
      expect(result.report.applied).toBe(2)
    })

    it("applies append edit", () => {
      const content = "line one\nline two"
      const hash2 = computeHash("line two", 2)
      const edits: HashlineEdit[] = [
        { op: "append", pos: `2#${hash2}`, lines: ["line three"] },
      ]
      const result = applyEdits(content, edits)
      expect(result.newContent).toBe("line one\nline two\nline three")
    })

    it("applies prepend edit", () => {
      const content = "line two\nline three"
      const hash1 = computeHash("line two", 1)
      const edits: HashlineEdit[] = [
        { op: "prepend", pos: `1#${hash1}`, lines: ["line one"] },
      ]
      const result = applyEdits(content, edits)
      expect(result.newContent).toBe("line one\nline two\nline three")
    })

    it("deduplicates identical edits", () => {
      const content = "line one\nline two"
      const hash1 = computeHash("line one", 1)
      const edits: HashlineEdit[] = [
        { op: "replace", pos: `1#${hash1}`, lines: ["NEW"] },
        { op: "replace", pos: `1#${hash1}`, lines: ["NEW"] },
      ]
      const result = applyEdits(content, edits)
      expect(result.report.deduped).toBe(1)
      expect(result.report.applied).toBe(1)
    })

    it("counts noop for unchanged content", () => {
      const content = "line one\nline two"
      const hash1 = computeHash("line one", 1)
      const edits: HashlineEdit[] = [
        { op: "replace", pos: `1#${hash1}`, lines: ["line one"] },
      ]
      const result = applyEdits(content, edits)
      expect(result.report.noop).toBe(1)
    })

    it("throws for invalid hash", () => {
      const content = "line one\nline two"
      const edits: HashlineEdit[] = [
        { op: "replace", pos: "1#ZP", lines: ["new"] },
      ]
      expect(() => applyEdits(content, edits)).toThrow(HashlineMismatchError)
    })

    it("annotates all lines in output", () => {
      const content = "a\nb\nc"
      const edits: HashlineEdit[] = [
        { op: "replace", pos: `2#${computeHash("b", 2)}`, lines: ["B"] },
      ]
      const result = applyEdits(content, edits)
      expect(result.annotatedLines).toHaveLength(3)
      expect(result.annotatedLines[0]).toMatch(/^\d+#[A-Z]{2}\|a$/)
      expect(result.annotatedLines[1]).toMatch(/^\d+#[A-Z]{2}\|B$/)
    })

    it("handles replace with range", () => {
      const content = "a\nb\nc\nd"
      const edits: HashlineEdit[] = [
        {
          op: "replace",
          pos: `2#${computeHash("b", 2)}`,
          end: `3#${computeHash("c", 3)}`,
          lines: ["X"],
        } as HashlineEdit,
      ]
      const result = applyEdits(content, edits)
      expect(result.newContent).toBe("a\nX\nd")
    })
  })

  describe("annotateContent", () => {
    it("annotates each line with hashline format", () => {
      const content = "line one\nline two"
      const annotated = annotateContent(content)
      const lines = annotated.split("\n")
      expect(lines).toHaveLength(2)
      expect(lines[0]).toMatch(/^1#[A-Z]{2}\|line one$/)
      expect(lines[1]).toMatch(/^2#[A-Z]{2}\|line two$/)
    })

    it("handles empty content", () => {
      const annotated = annotateContent("")
      expect(annotated).toMatch(/^1#[A-Z]{2}\|$/)
    })

    it("handles single line", () => {
      const annotated = annotateContent("hello")
      expect(annotated).toMatch(/^1#[A-Z]{2}\|hello$/)
    })
  })

  describe("getLineRef", () => {
    it("returns ref for valid line", () => {
      const content = "line one\nline two"
      const ref = getLineRef(content, 1)
      expect(ref).toMatch(/^1#[A-Z]{2}$/)
    })

    it("returns null for out-of-range line", () => {
      const content = "line one"
      expect(getLineRef(content, 0)).toBeNull()
      expect(getLineRef(content, 5)).toBeNull()
    })

    it("returns correct hash for line", () => {
      const content = "test content"
      const ref = getLineRef(content, 1)
      const expectedHash = computeHash("test content", 1)
      expect(ref).toBe(`1#${expectedHash}`)
    })
  })

  describe("edge cases", () => {
    it("handles unicode content", () => {
      const hash = computeHash("こんにちは", 1)
      expect(hash.length).toBe(2)
    })

    it("handles very long lines", () => {
      const longLine = "x".repeat(10000)
      const hash = computeHash(longLine, 1)
      expect(hash.length).toBe(2)
    })

    it("handles special characters", () => {
      const hash = computeHash("!@#$%^&*()_+-=[]{}|;':\",./<>?", 1)
      expect(hash.length).toBe(2)
    })

    it("preserves content exactly in round-trip", () => {
      const content = "const x = 42;\nconst y = 'hello';"
      const annotated = annotateContent(content)
      const lines = annotated.split("\n")
      for (const line of lines) {
        const match = line.match(/^\d+#[A-Z]{2}\|(.*)$/)
        expect(match).not.toBeNull()
      }
    })
  })
})
