import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { type Program, parseProgram } from './schema';

/** Thư mục YAML nằm cạnh `src` và `dist`, nên đúng cả khi chạy từ mã nguồn lẫn bản build. */
export const PROGRAMS_DATA_DIR = join(__dirname, '..', 'data');

/**
 * Đọc mọi program trong `data/`, theo thứ tự tên file. Thất bại ngay (ném lỗi nêu tên file)
 * khi một file sai schema, hoặc id không khớp tên file, hoặc hai file trùng id.
 */
export function loadPrograms(dir: string = PROGRAMS_DATA_DIR): Program[] {
  const files = readdirSync(dir)
    .filter((f) => f.endsWith('.yaml'))
    .sort();
  const seen = new Set<string>();
  return files.map((file) => {
    let program: Program;
    try {
      program = parseProgram(readFileSync(join(dir, file), 'utf8'));
    } catch (error) {
      throw new Error(`Program ${file} không hợp lệ: ${String(error)}`, {
        cause: error,
      });
    }
    if (program.id !== file.replace(/\.yaml$/, '')) {
      throw new Error(
        `Program ${file}: id "${program.id}" không khớp tên file`,
      );
    }
    if (seen.has(program.id)) {
      throw new Error(`Program ${file}: trùng id "${program.id}"`);
    }
    seen.add(program.id);
    return program;
  });
}
