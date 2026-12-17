import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import i18n from '../../src/i18n';
import LoginForm from '../../src/components/forms/LoginForm';
import RegisterForm from '../../src/components/forms/RegisterForm';
import ComplaintForm from '../../src/components/forms/ComplaintForm';
import { ToastProvider } from '../../src/context/ToastContext';
import { AppError } from '../../src/utils/errorHandler';

const wrap = (ui) =>
  render(
    <MemoryRouter>
      <ToastProvider>{ui}</ToastProvider>
    </MemoryRouter>,
  );

beforeEach(async () => {
  sessionStorage.clear();
  await i18n.changeLanguage('en');
});

/** The visible one-line error tied to an input via aria-describedby. */
function errorFor(input) {
  const ids = (input.getAttribute('aria-describedby') || '').split(/\s+/).filter(Boolean);
  const errorId = ids.find((id) => id.endsWith('-error'));
  return (errorId && document.getElementById(errorId)?.textContent) || '';
}

describe('LoginForm inline validation', () => {
  it('shows one-line errors under each field on submit, focuses the first invalid field and does not call the server', async () => {
    const user = userEvent.setup();
    const signInFn = vi.fn();
    wrap(<LoginForm signInFn={signInFn} />);

    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    const email = screen.getByLabelText(/Email/);
    const password = screen.getByLabelText(/^Password/);
    await waitFor(() => expect(email).toHaveAttribute('aria-invalid', 'true'));
    expect(errorFor(email)).toContain('Enter your email.');
    expect(errorFor(password)).toContain('Enter your password.');
    expect(screen.getByRole('alert')).toHaveTextContent('Please fix 2 fields below.');
    expect(email).toHaveFocus();
    expect(signInFn).not.toHaveBeenCalled();
  });

  it('validates on blur and clears the error as soon as the value becomes valid', async () => {
    const user = userEvent.setup();
    wrap(<LoginForm signInFn={vi.fn()} />);
    const email = screen.getByLabelText(/Email/);

    await user.type(email, 'not-an-email');
    await user.tab();
    await waitFor(() => expect(errorFor(email)).toContain('Enter a valid email address.'));

    await user.clear(email);
    await user.type(email, 'driver@example.com');
    await waitFor(() => expect(email).toHaveAttribute('aria-invalid', 'false'));
    expect(errorFor(email)).toBe('');
  });

  it('shows a generic error on failed sign-in and prevents duplicate submits', async () => {
    const user = userEvent.setup();
    let reject;
    const signInFn = vi.fn(
      () =>
        new Promise((_, r) => {
          reject = r;
        }),
    );
    wrap(<LoginForm signInFn={signInFn} />);
    await user.type(screen.getByLabelText(/Email/), 'driver@example.com');
    await user.type(screen.getByLabelText(/^Password/), 'Wrong-pass1');
    const button = screen.getByRole('button', { name: /Sign in/ });
    await user.click(button);
    await waitFor(() => expect(button).toBeDisabled());
    await user.click(button);
    expect(signInFn).toHaveBeenCalledTimes(1);

    reject(new AppError('invalid_credentials'));
    await waitFor(() => expect(screen.getByRole('alert')).toHaveTextContent('Incorrect email or password.'));
  });
});

describe('RegisterForm', () => {
  it('requires a strong password, matching confirmation and privacy acceptance', async () => {
    const user = userEvent.setup();
    const signUpFn = vi.fn();
    wrap(<RegisterForm signUpFn={signUpFn} onRegistered={vi.fn()} />);

    await user.type(screen.getByLabelText(/Full name/), 'Asha Deshmukh');
    await user.type(screen.getByLabelText(/Email/), 'asha@example.com');
    await user.type(screen.getByLabelText(/^Password/), 'weakpass');
    await user.type(screen.getByLabelText(/Confirm password/), 'different');
    await user.click(screen.getByRole('button', { name: 'Create account' }));

    await waitFor(() => expect(errorFor(screen.getByLabelText(/^Password/))).toContain('Add uppercase, lowercase and a number.'));
    expect(errorFor(screen.getByLabelText(/Confirm password/))).toContain('Passwords do not match.');
    expect(screen.getByText('Accept the privacy notice to continue.')).toBeInTheDocument();
    expect(signUpFn).not.toHaveBeenCalled();
  });

  it('only offers driver and contributor at public sign-up', () => {
    wrap(<RegisterForm signUpFn={vi.fn()} onRegistered={vi.fn()} />);
    const radios = screen.getAllByRole('radio').map((r) => r.value);
    expect(radios).toEqual(['driver', 'contributor']);
  });
});

describe('ComplaintForm', () => {
  it('requires a category and a description of at least 10 characters', async () => {
    const user = userEvent.setup();
    wrap(<ComplaintForm zones={[]} />);
    await user.type(screen.getByLabelText(/What happened/), 'short');
    await user.click(screen.getByRole('button', { name: 'Send complaint' }));
    await waitFor(() => expect(errorFor(screen.getByLabelText(/Category/))).toContain('Choose a category.'));
    expect(errorFor(screen.getByLabelText(/What happened/))).toContain('Use at least 10 characters.');
  });
});

describe('translated validation messages', () => {
  it('renders field errors in Marathi when Marathi is selected', async () => {
    await i18n.changeLanguage('mr');
    const user = userEvent.setup();
    wrap(<LoginForm signInFn={vi.fn()} />);
    await user.click(screen.getByRole('button', { name: 'साइन इन' }));
    await waitFor(() => expect(screen.getByText('तुमचा ईमेल टाका.')).toBeInTheDocument());
  });
});
