import { DataBoundaryError } from "../core/data.js";
import { PureLibrary, TYPE_BOOL, TYPE_NUM, TYPE_TEXT, typeList } from "../core/types.js";

function isHighSurrogate(code: number): boolean {
  return code >= 0xd800 && code <= 0xdbff;
}

function isLowSurrogate(code: number): boolean {
  return code >= 0xdc00 && code <= 0xdfff;
}

export const STD_TEXT: PureLibrary = {
  id: "std.text",
  version: "1",
  functions: [
    {
      name: "text.slice",
      library: "std.text",
      version: "1",
      params: [{ name: "s", type: TYPE_TEXT }, { name: "start", type: TYPE_NUM }, { name: "end", type: TYPE_NUM }],
      returnType: TYPE_TEXT,
      summary: "Slice text by UTF-16 code units [start, end), rejecting split surrogate pairs",
      impl: ([sRaw, startRaw, endRaw], ctx) => {
        const s = sRaw as string;
        const start = startRaw as number;
        const end = endRaw as number;
        if (!Number.isInteger(start) || !Number.isInteger(end) || start < 0 || end < start || end > s.length) {
          throw new DataBoundaryError("INDEX_OUT_OF_BOUNDS", `Invalid text.slice [${start}, ${end}) for length ${s.length}`);
        }
        if (start > 0 && isLowSurrogate(s.charCodeAt(start)) && isHighSurrogate(s.charCodeAt(start - 1))) {
          throw new DataBoundaryError("INVALID_UNICODE_BOUNDARY", `text.slice start=${start} splits a surrogate pair`);
        }
        if (end < s.length && isLowSurrogate(s.charCodeAt(end)) && isHighSurrogate(s.charCodeAt(end - 1))) {
          throw new DataBoundaryError("INVALID_UNICODE_BOUNDARY", `text.slice end=${end} splits a surrogate pair`);
        }
        ctx.burnFuel(Math.max(1, Math.ceil((end - start) / 64)));
        return s.slice(start, end);
      },
    },
    {
      name: "text.contains",
      library: "std.text",
      version: "1",
      params: [{ name: "s", type: TYPE_TEXT }, { name: "part", type: TYPE_TEXT }],
      returnType: TYPE_BOOL,
      summary: "True if s contains part",
      impl: ([sRaw, partRaw], ctx) => {
        const s = sRaw as string;
        const part = partRaw as string;
        ctx.burnFuel(Math.max(1, Math.ceil((s.length + part.length) / 64)));
        return s.includes(part);
      },
    },
    {
      name: "text.split",
      library: "std.text",
      version: "1",
      params: [{ name: "s", type: TYPE_TEXT }, { name: "sep", type: TYPE_TEXT }],
      returnType: typeList(TYPE_TEXT),
      summary: "Split text by non-empty separator",
      impl: ([sRaw, sepRaw], ctx) => {
        const s = sRaw as string;
        const sep = sepRaw as string;
        if (sep.length === 0) {
          throw new DataBoundaryError("INVALID_ARGUMENT", "text.split separator must be non-empty");
        }
        ctx.burnFuel(Math.max(1, Math.ceil(s.length / 32)));
        const parts: string[] = [];
        let start = 0;
        while (true) {
          if (parts.length >= ctx.limits.maxListLength) {
            throw new DataBoundaryError("LIST_TOO_LONG", `text.split output exceeds maxListLength (${ctx.limits.maxListLength})`);
          }
          const idx = s.indexOf(sep, start);
          if (idx === -1) {
            parts.push(s.slice(start));
            break;
          }
          parts.push(s.slice(start, idx));
          start = idx + sep.length;
        }
        return Object.freeze(parts);
      },
    },
    {
      name: "text.join",
      library: "std.text",
      version: "1",
      params: [{ name: "xs", type: typeList(TYPE_TEXT) }, { name: "sep", type: TYPE_TEXT }],
      returnType: TYPE_TEXT,
      summary: "Join list of strings with separator",
      impl: ([xsRaw, sepRaw], ctx) => {
        const xs = xsRaw as readonly string[];
        const sep = sepRaw as string;
        let totalLen = xs.length > 1 ? (xs.length - 1) * sep.length : 0;
        for (let i = 0; i < xs.length; i++) {
          totalLen += xs[i]!.length;
        }
        ctx.burnFuel(Math.max(1, xs.length + Math.ceil(totalLen / 64)));
        if (totalLen > ctx.limits.maxStringLength) {
          throw new DataBoundaryError("STRING_TOO_LONG", `text.join output (${totalLen}) exceeds maxStringLength (${ctx.limits.maxStringLength})`);
        }
        return xs.join(sep);
      },
    },
    {
      name: "text.trim",
      library: "std.text",
      version: "1",
      params: [{ name: "s", type: TYPE_TEXT }],
      returnType: TYPE_TEXT,
      summary: "Trim leading and trailing ASCII whitespace (space, tab, LF, CR)",
      impl: ([sRaw], ctx) => {
        const s = sRaw as string;
        ctx.burnFuel(Math.max(1, Math.ceil(s.length / 64)));
        return s.replace(/^[ \t\r\n]+|[ \t\r\n]+$/g, "");
      },
    },
    {
      name: "text.parse_num_or",
      library: "std.text",
      version: "1",
      params: [{ name: "s", type: TYPE_TEXT }, { name: "fallback", type: TYPE_NUM }],
      returnType: TYPE_NUM,
      summary: "Parse strict finite decimal/scientific number or return fallback",
      impl: ([sRaw, fbRaw], ctx) => {
        const raw = sRaw as string;
        const fb = fbRaw as number;
        ctx.burnFuel(Math.max(1, Math.ceil(raw.length / 64)));
        const s = raw.replace(/^[ \t\r\n]+|[ \t\r\n]+$/g, "");
        if (!/^[+-]?(?:[0-9]+(?:\.[0-9]+)?|\.[0-9]+)(?:[eE][+-]?[0-9]+)?$/.test(s)) {
          return fb === 0 ? 0 : fb;
        }
        const n = Number(s);
        if (!Number.isFinite(n)) return fb === 0 ? 0 : fb;
        return n === 0 ? 0 : n;
      },
    },
  ],
};
