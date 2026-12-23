import type { Metadata } from 'next';
import { SignInForm } from './sign-in-form';

export const metadata: Metadata = { title: 'Sign in' };

export default function SignInPage() {
  return (
    <div className="mx-auto grid max-w-sm gap-6">
      <h1 className="text-3xl font-semibold">Sign in</h1>
      <SignInForm />
    </div>
  );
}
