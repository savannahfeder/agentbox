// THE PHONE APP'S CONFIG LOADS WITHOUT THE PHONE APP'S PACKAGES (2026-11-23).
// The redesign's launch-screen fix imported expo/config-plugins at run time in
// mobile/app.config.ts. Twelve tests import that file, and in a task folder
// with no mobile/node_modules every one failed with "Failed to load url
// expo/config-plugins", which held the redesign's ship. Measured by reading
// the config's imports: one value import from a package outside the phone app.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import { builtinModules } from 'node:module';

const config = fs.readFileSync('mobile/app.config.ts', 'utf8');
const valueImports = [...config.matchAll(/^import\s+(?!type\s)[^;]*?from\s+'([^']+)'/gm)].map((m) => m[1]);
const fromAPackage = (spec: string) =>
  !spec.startsWith('.') && !spec.startsWith('node:') && !builtinModules.includes(spec);

describe('mobile/app.config.ts', () => {
  it('reads its imports', () => {
    expect(valueImports).toContain('node:fs');
    expect(fromAPackage('expo/config-plugins')).toBe(true);
    expect(fromAPackage('../shared/product-name.mjs')).toBe(false);
    expect(fromAPackage('node:path')).toBe(false);
  });
  it('imports no package at run time, only types', () => {
    expect(valueImports.filter(fromAPackage)).toEqual([]);
  });
});
