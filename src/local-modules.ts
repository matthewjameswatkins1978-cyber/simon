import fs from "node:fs";
import path from "node:path";
import {DEFAULT_LIMITS,isValidModuleId,type ModuleResolver} from "./core/index.js";

export function createOfflineCliModuleResolver(dirs: readonly string[], explicitPairs: readonly string[]): ModuleResolver | undefined {
  if (dirs.length === 0 && explicitPairs.length === 0) return undefined;
  const explicit = new Map<string, string>();
  for (const pair of explicitPairs) {
    const eq = pair.indexOf("=");
    if (eq > 0) {
      const id = pair.slice(0, eq);
      const file = pair.slice(eq + 1);
      if (isValidModuleId(id) && file.length > 0) {
        explicit.set(id, path.resolve(file));
      }
    }
  }
  const resolvedDirs = dirs.map((d) => path.resolve(d));
  return {
    resolve(moduleId: string) {
      if (!isValidModuleId(moduleId)) return null;
      const expPath = explicit.get(moduleId);
      if (expPath && fs.existsSync(expPath)) {
        const st = fs.statSync(expPath);
        if (st.isFile()) {
          if (st.size > DEFAULT_LIMITS.maxSourceBytes) {
            return {
              moduleId,
              source: "",
              error: {
                code: "SOURCE_TOO_LARGE",
                message: `Module '${moduleId}' file size (${st.size} bytes) exceeds maxSourceBytes (${DEFAULT_LIMITS.maxSourceBytes})`,
              },
            };
          }
          return { moduleId, source: fs.readFileSync(expPath, "utf8") };
        }
      }
      const relSlash = `${moduleId.split(".").join(path.sep)}.simon`;
      const relUnderscore = `${moduleId.split(".").join("_")}.simon`;
      const relDot = `${moduleId}.simon`;
      for (const dir of resolvedDirs) {
        for (const rel of [relSlash, relUnderscore, relDot]) {
          const candidate = path.resolve(dir, rel);
          if (!candidate.startsWith(dir + path.sep) && candidate !== dir) continue;
          if (fs.existsSync(candidate)) {
            const relReal=path.relative(fs.realpathSync(dir),fs.realpathSync(candidate));
            if(relReal===".."||relReal.startsWith(".."+path.sep)||path.isAbsolute(relReal))continue;
            const st = fs.statSync(candidate);
            if (st.isFile()) {
              if (st.size > DEFAULT_LIMITS.maxSourceBytes) {
                return {
                  moduleId,
                  source: "",
                  error: {
                    code: "SOURCE_TOO_LARGE",
                    message: `Module '${moduleId}' file size (${st.size} bytes) exceeds maxSourceBytes (${DEFAULT_LIMITS.maxSourceBytes})`,
                  },
                };
              }
              return { moduleId, source: fs.readFileSync(candidate, "utf8") };
            }
          }
        }
      }
      return null;
    },
  };
}
