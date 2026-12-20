import { hasLoneSurrogate } from "./data.js";
import { DEFAULT_LIMITS, Diagnostic, Limits, Span } from "./types.js";

export type TokenKind =
  | "KW_TYPE"
  | "KW_FN"
  | "KW_ON"
  | "KW_LET"
  | "KW_IF"
  | "KW_ELSE"
  | "KW_MATCH"
  | "BOOL"
  | "IDENT"
  | "HOLE"
  | "NUM"
  | "RAT"
  | "TEXT"
  | "AT"
  | "ARROW"
  | "FAT_ARROW"
  | "PIPE"
  | "BAR"
  | "DOTDOT"
  | "CONCAT"
  | "EQ"
  | "NEQ"
  | "LTE"
  | "GTE"
  | "AND"
  | "OR"
  | "PLUS"
  | "MINUS"
  | "STAR"
  | "SLASH"
  | "PERCENT"
  | "LT"
  | "GT"
  | "BANG"
  | "ASSIGN"
  | "LPAREN"
  | "RPAREN"
  | "LBRACE"
  | "RBRACE"
  | "LBRACKET"
  | "RBRACKET"
  | "COMMA"
  | "COLON"
  | "DOT"
  | "NEWLINE"
  | "EOF";

export interface Token {
  readonly kind: TokenKind;
  readonly value: string;
  readonly span: Span;
}

const KEYWORDS: Readonly<Record<string, TokenKind>> = {
  type: "KW_TYPE",
  fn: "KW_FN",
  on: "KW_ON",
  let: "KW_LET",
  if: "KW_IF",
  else: "KW_ELSE",
  match: "KW_MATCH",
  true: "BOOL",
  false: "BOOL",
};

const TWO_CHAR_OPS: Readonly<Record<string, TokenKind>> = {
  "->": "ARROW",
  "=>": "FAT_ARROW",
  "|>": "PIPE",
  "..": "DOTDOT",
  "++": "CONCAT",
  "==": "EQ",
  "!=": "NEQ",
  "<=": "LTE",
  ">=": "GTE",
  "&&": "AND",
  "||": "OR",
};

const ONE_CHAR_OPS: Readonly<Record<string, TokenKind>> = {
  "+": "PLUS",
  "-": "MINUS",
  "*": "STAR",
  "/": "SLASH",
  "%": "PERCENT",
  "<": "LT",
  ">": "GT",
  "!": "BANG",
  "=": "ASSIGN",
  "(": "LPAREN",
  ")": "RPAREN",
  "{": "LBRACE",
  "}": "RBRACE",
  "[": "LBRACKET",
  "]": "RBRACKET",
  ",": "COMMA",
  ":": "COLON",
  ".": "DOT",
  "@": "AT",
  "|": "BAR",
};

function isIdentStart(ch: string): boolean {
  return (ch >= "a" && ch <= "z") || (ch >= "A" && ch <= "Z") || ch === "_";
}

function isIdentCont(ch: string): boolean {
  return isIdentStart(ch) || (ch >= "0" && ch <= "9");
}

function isDigit(ch: string): boolean {
  return ch >= "0" && ch <= "9";
}

export function lex(
  source: string,
  limits: Limits = DEFAULT_LIMITS
): { tokens: Token[]; diagnostics: Diagnostic[] } {
  const byteLen = new TextEncoder().encode(source).byteLength;
  if (byteLen > limits.maxSourceBytes) {
    return {
      tokens: [{ kind: "EOF", value: "", span: { start: 0, end: 0, line: 1, col: 1 } }],
      diagnostics: [
        {
          code: "SOURCE_TOO_LARGE",
          severity: "error",
          message: `Source size ${byteLen} bytes exceeds maxSourceBytes (${limits.maxSourceBytes})`,
          span: { start: 0, end: Math.min(source.length, 1), line: 1, col: 1 },
        },
      ],
    };
  }

  const tokens: Token[] = [];
  const diagnostics: Diagnostic[] = [];
  let i = 0;
  let line = 1;
  let col = 1;

  const pushError = (code: string, message: string, start: number, end: number, sLine: number, sCol: number) => {
    if (diagnostics.length < limits.maxDiagnostics) {
      diagnostics.push({ code, severity: "error", message, span: { start, end, line: sLine, col: sCol } });
    }
  };

  while (i < source.length) {
    const ch = source[i]!;

    if (ch === " " || ch === "\t" || ch === "\r") {
      i++;
      col++;
      continue;
    }

    if (ch === "\n") {
      tokens.push({ kind: "NEWLINE", value: "\n", span: { start: i, end: i + 1, line, col } });
      i++;
      line++;
      col = 1;
      continue;
    }

    if (ch === "/" && source[i + 1] === "/") {
      while (i < source.length && source[i] !== "\n") {
        i++;
        col++;
      }
      continue;
    }

    const start = i;
    const sLine = line;
    const sCol = col;

    // String literal
    if (ch === '"') {
      i++;
      col++;
      let text = "";
      let closed = false;
      let hadEscapeError = false;
      while (i < source.length) {
        const c = source[i]!;
        if (c === '"') {
          i++;
          col++;
          closed = true;
          break;
        }
        if (c === "\n") break;
        if (c === "\\") {
          i++;
          col++;
          if (i >= source.length) break;
          const esc = source[i]!;
          if (esc === '"') text += '"';
          else if (esc === "\\") text += "\\";
          else if (esc === "n") text += "\n";
          else if (esc === "t") text += "\t";
          else if (esc === "r") text += "\r";
          else if (esc === "u") {
            if (source[i + 1] === "{") {
              const closeBrace = source.indexOf("}", i + 2);
              const hex = closeBrace !== -1 ? source.slice(i + 2, closeBrace) : "";
              if (closeBrace === -1 || !/^[0-9a-fA-F]{1,6}$/.test(hex)) {
                hadEscapeError = true;
                pushError("INVALID_ESCAPE", "Invalid \\u{...} Unicode escape", i - 1, i + 2, line, col - 1);
              } else {
                const cp = parseInt(hex, 16);
                if (cp > 0x10ffff || (cp >= 0xd800 && cp <= 0xdfff)) {
                  hadEscapeError = true;
                  pushError("INVALID_ESCAPE", `Invalid Unicode scalar value U+${hex}`, i - 1, closeBrace + 1, line, col - 1);
                } else {
                  text += String.fromCodePoint(cp);
                }
                const advanceCount = closeBrace - i;
                i += advanceCount;
                col += advanceCount;
              }
            } else {
              const hex = source.slice(i + 1, i + 5);
              if (!/^[0-9a-fA-F]{4}$/.test(hex)) {
                hadEscapeError = true;
                pushError("INVALID_ESCAPE", "Invalid \\uXXXX Unicode escape", i - 1, i + 1, line, col - 1);
              } else {
                text += String.fromCharCode(parseInt(hex, 16));
                i += 4;
                col += 4;
              }
            }
          } else {
            hadEscapeError = true;
            pushError("INVALID_ESCAPE", `Unsupported escape sequence \\${esc}`, i - 1, i + 1, line, col - 1);
          }
          i++;
          col++;
        } else {
          text += c;
          i++;
          col++;
        }
      }
      if (!closed) {
        pushError("UNTERMINATED_STRING", "Unterminated string literal", start, i, sLine, sCol);
      } else if (!hadEscapeError && hasLoneSurrogate(text)) {
        pushError("INVALID_ESCAPE", "Unpaired UTF-16 surrogate in string literal", start, i, sLine, sCol);
      } else if (text.length > limits.maxStringLength) {
        pushError("STRING_TOO_LONG", `String length ${text.length} exceeds maxStringLength (${limits.maxStringLength})`, start, i, sLine, sCol);
      } else {
        tokens.push({ kind: "TEXT", value: text, span: { start, end: i, line: sLine, col: sCol } });
      }
      continue;
    }

    // Typed hole ?name
    if (ch === "?") {
      i++;
      col++;
      let name = "";
      if (i < source.length && isIdentStart(source[i]!)) {
        while (i < source.length && isIdentCont(source[i]!)) {
          name += source[i]!;
          i++;
          col++;
        }
        tokens.push({ kind: "HOLE", value: name, span: { start, end: i, line: sLine, col: sCol } });
      } else {
        pushError("INVALID_HOLE", "Expected identifier after '?'", start, i, sLine, sCol);
      }
      continue;
    }

    // Number or contiguous rational literal
    if (isDigit(ch)) {
      let raw = "";
      while (i < source.length && isDigit(source[i]!)) {
        raw += source[i]!;
        i++;
        col++;
      }
      // Check for contiguous rational literal <digits>/<digits>r (or malformed variants)
      if (source[i] === "/" && i + 1 < source.length && isDigit(source[i + 1]!)) {
        let j = i + 1;
        let denPart = "";
        while (j < source.length && isDigit(source[j]!)) {
          denPart += source[j]!;
          j++;
        }
        if (source[j] === "." && j + 1 < source.length && isDigit(source[j + 1]!)) {
          let k = j + 1;
          while (k < source.length && isDigit(source[k]!)) k++;
          if (source[k] === "r") {
            while (source[k] === "r") k++;
            col += k - i;
            i = k;
            pushError("MALFORMED_RATIONAL", `Decimal denominator in rational literal '${source.slice(start, i)}'`, start, i, sLine, sCol);
            continue;
          }
        }
        if (source[j] === "r") {
          if (source[j + 1] === "r") {
            let k = j;
            while (source[k] === "r") k++;
            col += k - i;
            i = k;
            pushError("MALFORMED_RATIONAL", `Invalid double 'r' suffix in rational literal '${source.slice(start, i)}'`, start, i, sLine, sCol);
            continue;
          }
          if (j + 1 >= source.length || !isIdentCont(source[j + 1]!)) {
            const end = j + 1;
            col += end - i;
            i = end;
            const n = Number(raw);
            const d = Number(denPart);
            if (!Number.isSafeInteger(n) || !Number.isSafeInteger(d)) {
              pushError("SAFE_INTEGER_OVERFLOW", `Rational literal '${raw}/${denPart}r' exceeds safe integer bounds`, start, i, sLine, sCol);
            } else if (d === 0) {
              pushError("INVALID_RATIONAL", `Rational literal '${raw}/${denPart}r' cannot have zero denominator`, start, i, sLine, sCol);
            } else {
              tokens.push({ kind: "RAT", value: `${raw}/${denPart}r`, span: { start, end: i, line: sLine, col: sCol } });
            }
            continue;
          }
        }
      }
      if (source[i] === "." && i + 1 < source.length && isDigit(source[i + 1]!)) {
        raw += ".";
        i++;
        col++;
        while (i < source.length && isDigit(source[i]!)) {
          raw += source[i]!;
          i++;
          col++;
        }
      }
      if (source[i] === "e" || source[i] === "E") {
        const next1 = source[i + 1];
        const next2 = source[i + 2];
        const hasExpDigits =
          (next1 !== undefined && isDigit(next1)) ||
          ((next1 === "+" || next1 === "-") && next2 !== undefined && isDigit(next2));
        if (hasExpDigits) {
          raw += source[i]!;
          i++;
          col++;
          if (source[i] === "+" || source[i] === "-") {
            raw += source[i]!;
            i++;
            col++;
          }
          while (i < source.length && isDigit(source[i]!)) {
            raw += source[i]!;
            i++;
            col++;
          }
        }
      }
      if (source[i] === "r" && (i + 1 >= source.length || !isIdentCont(source[i + 1]!) || source[i + 1] === "r")) {
        while (source[i] === "r") {
          i++;
          col++;
        }
        pushError("MALFORMED_RATIONAL", `Malformed rational literal '${source.slice(start, i)}'`, start, i, sLine, sCol);
        continue;
      }
      const n = Number(raw);
      if (!Number.isFinite(n)) {
        pushError("NON_FINITE_NUMBER", `Numeric literal '${raw}' is not finite`, start, i, sLine, sCol);
      } else {
        tokens.push({ kind: "NUM", value: raw, span: { start, end: i, line: sLine, col: sCol } });
      }
      continue;
    }

    // Identifier / Keyword
    if (isIdentStart(ch)) {
      let ident = "";
      while (i < source.length && isIdentCont(source[i]!)) {
        ident += source[i]!;
        i++;
        col++;
      }
      const kw = Object.prototype.hasOwnProperty.call(KEYWORDS, ident) ? KEYWORDS[ident] : undefined;
      tokens.push({ kind: kw ?? "IDENT", value: ident, span: { start, end: i, line: sLine, col: sCol } });
      continue;
    }

    // Three-dot malformed range
    if (source.slice(i, i + 3) === "...") {
      i += 3;
      col += 3;
      pushError("MALFORMED_RANGE", "Unexpected '...' (use '..' for half-open range)", start, i, sLine, sCol);
      continue;
    }

    // Two-char operator
    const two = source.slice(i, i + 2);
    const twoKind = Object.prototype.hasOwnProperty.call(TWO_CHAR_OPS, two) ? TWO_CHAR_OPS[two] : undefined;
    if (twoKind) {
      i += 2;
      col += 2;
      tokens.push({ kind: twoKind, value: two, span: { start, end: i, line: sLine, col: sCol } });
      continue;
    }

    // One-char operator / punctuation
    const oneKind = Object.prototype.hasOwnProperty.call(ONE_CHAR_OPS, ch) ? ONE_CHAR_OPS[ch] : undefined;
    if (oneKind) {
      i++;
      col++;
      tokens.push({ kind: oneKind, value: ch, span: { start, end: i, line: sLine, col: sCol } });
      continue;
    }

    i++;
    col++;
    pushError("UNEXPECTED_CHAR", `Unexpected character '${ch}'`, start, i, sLine, sCol);
  }

  tokens.push({ kind: "EOF", value: "", span: { start: i, end: i, line, col } });
  return { tokens, diagnostics };
}
