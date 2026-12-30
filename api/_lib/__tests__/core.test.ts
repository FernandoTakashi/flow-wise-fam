import { readFile } from 'node:fs/promises';
import { describe, expect, it } from 'vitest';
import { bundleCore, OUT } from '../../../scripts/build-core.mjs';

describe('núcleo compartilhado', () => {
  it('o arquivo gerado está em dia com src/core (senão: npm run build:core)', async () => {
    const saved = await readFile(OUT, 'utf8');
    expect(saved.replace(/\r\n/g, '\n') === (await bundleCore()).replace(/\r\n/g, '\n')).toBe(true);
  });
});
