// @vitest-environment jsdom
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';

const signIn = vi.fn();
const auth = { signIn, sessionExpired: false, sendPasswordReset: vi.fn() };
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => auth }));

import { LoginPage } from '@/pages/AuthPages';

describe('login screen', () => {
  it('validates input, shows invalid-login errors and passes "keep me signed in"', async () => {
    const user = userEvent.setup();
    render(<LoginPage />);
    expect(screen.queryByText(/sign up/i)).toBeNull(); // no public sign-up link
    await user.click(screen.getByRole('button', { name: /sign in/i }));
    expect(await screen.findByText('Enter your email address.')).toBeInTheDocument();

    signIn.mockResolvedValueOnce('Incorrect email or password.');
    await user.type(screen.getByLabelText('Email'), 'a@example.test');
    await user.type(screen.getByLabelText('Password'), 'wrong-password');
    await user.click(screen.getByLabelText(/keep me signed in/i));
    await user.click(screen.getByRole('button', { name: /sign in/i }));
    expect(signIn).toHaveBeenCalledWith('a@example.test', 'wrong-password', true);
    expect(await screen.findByText('Incorrect email or password.')).toBeInTheDocument();
  });

  it('shows the session-expired notice', () => {
    auth.sessionExpired = true;
    render(<LoginPage />);
    expect(screen.getByText(/session expired/i)).toBeInTheDocument();
    auth.sessionExpired = false;
  });
});
