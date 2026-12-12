import { screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { AuthFailure } from '@/auth/gateway';
import { readGoogleNext, saveGoogleNext } from '@/auth/next';
import { AN, clearDb, PASSWORD } from '@/auth/testing';
import { openApp } from '@/test/open-app';

afterEach(async () => {
  saveGoogleNext(null);
  await clearDb();
});

async function fillSignUp(fields: {
  email: string;
  password: string;
  confirm: string;
}) {
  const user = userEvent.setup();
  await user.type(await screen.findByLabelText('Email'), fields.email);
  await user.type(screen.getByLabelText('Password'), fields.password);
  await user.type(screen.getByLabelText('Confirm password'), fields.confirm);
  await user.click(screen.getByRole('button', { name: 'Create account' }));
}

describe('đăng nhập', () => {
  it('email sai định dạng: báo lỗi ở ô email, không đăng nhập', async () => {
    const user = userEvent.setup();
    const { auth } = await openApp('/sign-in');
    await user.type(await screen.findByLabelText('Email'), 'an@');
    await user.type(screen.getByLabelText('Password'), PASSWORD);
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    expect(
      await screen.findByText('Enter an email like name@example.com.'),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Email')).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    expect(auth.getState()).toEqual({ status: 'signed-out' });
  });

  it('sai mật khẩu: báo lỗi đã dịch, ở lại màn đăng nhập', async () => {
    const user = userEvent.setup();
    await openApp('/sign-in');
    await user.type(await screen.findByLabelText('Email'), AN.email);
    await user.type(screen.getByLabelText('Password'), 'wrong-password');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    const alert = await screen.findByRole('alert');
    expect(alert).toHaveTextContent('Couldn’t sign in');
    expect(alert).toHaveTextContent('Wrong email or password.');
  });

  it('không tới được Supabase: báo mất kết nối', async () => {
    const user = userEvent.setup();
    await openApp('/sign-in', {
      signIn: async () => {
        throw new AuthFailure('network');
      },
    });
    await user.type(await screen.findByLabelText('Email'), AN.email);
    await user.type(screen.getByLabelText('Password'), PASSWORD);
    await user.click(screen.getByRole('button', { name: 'Sign in' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'No connection. Try again when you’re connected.',
    );
  });

  it('đang offline: báo cần mạng cho lần đăng nhập đầu', async () => {
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
    await openApp('/sign-in');
    expect(await screen.findByText('You’re offline')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Continue with Google' }),
    ).toBeDisabled();
    vi.restoreAllMocks();
  });

  it('mở Google OAuth, giữ trang hẹn quay lại', async () => {
    const signInWithGoogle = vi.fn(async () => {});
    const user = userEvent.setup();
    await openApp('/sign-in?next=%2Fprogress', { signInWithGoogle });
    const google = await screen.findByRole('button', {
      name: 'Continue with Google',
    });
    await user.click(google);
    expect(signInWithGoogle).toHaveBeenCalledWith(
      new URL('/sign-in', window.location.origin).href,
    );
    expect(readGoogleNext()).toBe('/progress');
  });

  it('phiên Google sau callback được nhận và quay về trang đích', async () => {
    const user = { ...AN, provider: 'google' };
    saveGoogleNext('/me');
    const { auth, router } = await openApp('/sign-in?code=callback', {
      stored: { kind: 'session', user },
    });
    await screen.findByRole('heading', { name: 'Me' });
    expect(router.state.location.pathname).toBe('/me');
    expect(auth.getState()).toMatchObject({ status: 'signed-in', user });
    expect(readGoogleNext()).toBeNull();
  });

  it('hiện lỗi OAuth khi nhà cung cấp trả redirect thất bại', async () => {
    await openApp('/sign-in#error=access_denied');
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Sign-in couldn’t be completed. Please try again.',
    );
  });

  it('nút quên mật khẩu báo Coming soon', async () => {
    const user = userEvent.setup();
    await openApp('/sign-in');
    await user.click(
      await screen.findByRole('button', { name: 'Forgot password?' }),
    );
    expect(await screen.findByText('Coming soon.')).toBeInTheDocument();
  });
});

describe('đăng ký', () => {
  it('mật khẩu dưới 8 ký tự: báo lỗi, không tạo tài khoản', async () => {
    const { auth } = await openApp('/sign-up');
    await fillSignUp({
      email: 'chi@example.com',
      password: 'short',
      confirm: 'short',
    });
    expect(
      await screen.findByText('Use at least 8 characters.'),
    ).toBeInTheDocument();
    expect(auth.getState()).toEqual({ status: 'signed-out' });
  });

  it('nhập lại mật khẩu không khớp: báo lỗi ở ô nhập lại', async () => {
    const { auth } = await openApp('/sign-up');
    await fillSignUp({
      email: 'chi@example.com',
      password: PASSWORD,
      confirm: 'password2',
    });
    expect(
      await screen.findByText('Passwords don’t match.'),
    ).toBeInTheDocument();
    expect(screen.getByLabelText('Confirm password')).toHaveAttribute(
      'aria-invalid',
      'true',
    );
    expect(auth.getState()).toEqual({ status: 'signed-out' });
  });

  it('hợp lệ: tạo tài khoản và vào Today', async () => {
    await openApp('/sign-up');
    await fillSignUp({
      email: 'chi@example.com',
      password: PASSWORD,
      confirm: PASSWORD,
    });
    expect(
      await screen.findByRole('heading', { name: 'Today' }),
    ).toBeInTheDocument();
  });

  it('email đã có tài khoản: báo lỗi đã dịch', async () => {
    await openApp('/sign-up');
    await fillSignUp({
      email: AN.email,
      password: PASSWORD,
      confirm: PASSWORD,
    });
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'An account with this email already exists. Sign in instead.',
    );
  });

  it('gửi lại sau khi đã báo kiểm tra email: chỉ còn lỗi mới, không còn thông báo cũ', async () => {
    let needsConfirm = true;
    await openApp('/sign-up', {
      signUp: async () => {
        if (needsConfirm) {
          needsConfirm = false;
          return null;
        }
        throw new AuthFailure('user_already_exists');
      },
    });
    await fillSignUp({
      email: 'chi@example.com',
      password: PASSWORD,
      confirm: PASSWORD,
    });
    expect(await screen.findByText('Check your email')).toBeInTheDocument();

    await userEvent
      .setup()
      .click(screen.getByRole('button', { name: 'Create account' }));
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'An account with this email already exists.',
    );
    expect(screen.queryByText('Check your email')).not.toBeInTheDocument();
  });
});

describe('mở màn đăng nhập khi máy đã có chủ', () => {
  it('chưa đọc xong phiên (đang refresh token): ở lại màn đăng nhập', async () => {
    const lookup = new Promise<never>(() => {});
    const { router } = await openApp('/sign-in?next=%2Fme', {
      owner: AN,
      getSession: () => lookup,
    });
    expect(
      await screen.findByRole('button', { name: 'Sign in' }),
    ).toBeInTheDocument();
    await new Promise((resolve) => setTimeout(resolve, 50));
    expect(router.state.location.pathname).toBe('/sign-in');
  });

  it('phiên còn dùng được: chuyển về trang `next`', async () => {
    const { router } = await openApp('/sign-in?next=%2Fme', {
      owner: AN,
      stored: { kind: 'session', user: AN },
    });
    await vi.waitFor(() => expect(router.state.location.pathname).toBe('/me'));
  });
});
