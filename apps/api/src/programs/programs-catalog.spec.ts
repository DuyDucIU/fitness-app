import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadPrograms } from '@fitness/programs';
import { parse } from 'yaml';

/**
 * Program thật chỉ được dùng bài có trong catalog sẽ nạp vào DB (allowlist của seed):
 * bài lạ làm CI đỏ ở đây, không đợi tới lúc user chọn program (UC24).
 */
describe('program trong packages/programs', () => {
  const catalog = parse(
    readFileSync(join(__dirname, '../../prisma/seed/catalog.yaml'), 'utf8'),
  ) as { id: string }[];
  const catalogIds = new Set(catalog.map((e) => e.id));

  it.each(loadPrograms().map((p) => [p.id, p] as const))(
    '%s chỉ dùng bài có trong catalog',
    (_id, program) => {
      const missing = program.days
        .flatMap((d) => d.exercises.map((e) => e.exercise))
        .filter((id) => !catalogIds.has(id));
      expect(missing).toEqual([]);
    },
  );
});
