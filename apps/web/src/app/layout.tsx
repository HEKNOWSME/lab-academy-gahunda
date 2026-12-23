import type { Metadata } from 'next';
import Link from 'next/link';
import type { ReactNode } from 'react';
import './globals.css';

export const metadata: Metadata = { title: { default: 'Gahunda', template: '%s · Gahunda' }, description: 'Book a visit, a pitch or a chair in Kigali.' };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-dvh antialiased">
        <header className="border-b border-line">
          <nav aria-label="Main" className="mx-auto flex max-w-3xl items-center justify-between px-4">
            <Link href="/" className="inline-flex min-h-12 items-center text-lg font-semibold">
              Gahunda
            </Link>
            <Link href="/staff" className="inline-flex min-h-12 items-center text-sm text-quiet hover:text-ink">
              For staff
            </Link>
          </nav>
        </header>
        <main className="mx-auto max-w-3xl px-4 py-8">{children}</main>
      </body>
    </html>
  );
}
