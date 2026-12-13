/**
 * Chỉ nhận đường dẫn trong app (`/...`), tránh chuyển hướng sang site khác. Phân tích
 * như trình duyệt (`/\evil.com` cũng là `//evil.com`) rồi so origin; kết quả vẫn phải
 * không bắt đầu bằng `//` (vd `/.//evil.com` chuẩn hoá thành `//evil.com`), vì router
 * coi `//...` là URL tuyệt đối.
 */
export function safeNext(next: string | null): string {
  if (!next?.startsWith('/')) return '/';
  const origin = window.location.origin;
  let url: URL;
  try {
    url = new URL(next, origin);
  } catch {
    return '/';
  }
  const path = url.pathname + url.search + url.hash;
  return url.origin === origin && !path.startsWith('//') ? path : '/';
}

const GOOGLE_NEXT_KEY = 'fitness-google-next';

/** Giữ trang đích trong tab để OAuth dùng đúng callback /sign-in đã đăng ký. */
export function saveGoogleNext(next: string | null): void {
  try {
    if (next === null) window.sessionStorage.removeItem(GOOGLE_NEXT_KEY);
    else window.sessionStorage.setItem(GOOGLE_NEXT_KEY, safeNext(next));
  } catch {
    // Trình duyệt chặn sessionStorage: sau đăng nhập sẽ về Today.
  }
}

export function readGoogleNext(): string | null {
  try {
    return window.sessionStorage.getItem(GOOGLE_NEXT_KEY);
  } catch {
    return null;
  }
}
