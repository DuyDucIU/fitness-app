import { PrismaPg } from '@prisma/adapter-pg';

/** Prisma đọc timestamptz theo UTC. Đặt múi giờ ngay khi mở từng kết nối. */
export function createPrismaAdapter(connectionString: string) {
  const url = new URL(connectionString);
  const options = [url.searchParams.get('options'), '-c timezone=UTC']
    .filter(Boolean)
    .join(' ');
  // pg ưu tiên options trong URL hơn cấu hình truyền riêng.
  url.searchParams.delete('options');
  return new PrismaPg({ connectionString: url.toString(), options });
}
