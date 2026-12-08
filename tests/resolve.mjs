// Lets Node's own test runner load the app's TypeScript: "@/x" means src/x, and ".ts" can be left off.
import { existsSync } from "node:fs";
import { registerHooks } from "node:module";
import { fileURLToPath, pathToFileURL } from "node:url";

const src = new URL("../src/", import.meta.url);

registerHooks({
  resolve(specifier, context, next) {
    const base = specifier.startsWith("@/") ? new URL(specifier.slice(2), src) : specifier.startsWith(".") && context.parentURL ? new URL(specifier, context.parentURL) : null;
    if (base) {
      const path = fileURLToPath(base);
      for (const file of [path, `${path}.ts`, `${path}.tsx`]) {
        if (/\.(ts|tsx|mjs)$/.test(file) && existsSync(file)) return next(pathToFileURL(file).href, context);
      }
    }
    return next(specifier, context);
  },
});
