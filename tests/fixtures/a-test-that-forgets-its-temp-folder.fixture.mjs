import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'vitest';

test('makes a temp folder and never removes it', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'forgotten-'));
  fs.writeFileSync(path.join(dir, 'left.txt'), 'x');
  fs.writeFileSync(path.join(os.tmpdir(), 'loose-file.txt'), 'x');
});
