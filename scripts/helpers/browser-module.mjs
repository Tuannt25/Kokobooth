import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import ts from "typescript";

// Load the actual production TS modules in a synthetic browser fixture without
// running a second bundler or serving private test-only routes in the app.
export function browserModuleUrl(filename, cache = new Map()) {
  const absolute = path.resolve(filename);
  if (cache.has(absolute)) return cache.get(absolute);
  // Strip type-only imports first: renderer types may legitimately refer back
  // to their factory module without introducing a runtime import cycle.
  const source = ts.transpileModule(readFileSync(absolute, "utf8"), {
    compilerOptions: { target: ts.ScriptTarget.ES2020, module: ts.ModuleKind.ESNext },
  }).outputText;
  const compiled = source.replace(/from\s+(["'])(fflate|\.{1,2}\/[^"']+)\1/g, (_match, _quote, relative) => {
    if (relative === "fflate") return `from "${browserModuleUrl("node_modules/fflate/esm/browser.js", cache)}"`;
    const base = path.resolve(path.dirname(absolute), relative);
    const dependency = [base, `${base}.ts`, `${base}.js`].find((candidate) => existsSync(candidate));
    if (!dependency) throw new Error(`Cannot find browser fixture dependency ${relative} from ${filename}.`);
    return `from "${browserModuleUrl(dependency, cache)}"`;
  });
  const url = `data:text/javascript;base64,${Buffer.from(compiled).toString("base64")}`;
  cache.set(absolute, url);
  return url;
}
