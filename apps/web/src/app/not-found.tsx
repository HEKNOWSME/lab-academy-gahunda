import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="grid gap-3">
      <h1 className="text-2xl font-semibold">There is nothing at this address</h1>
      <Link href="/" className="inline-flex min-h-12 items-center font-medium text-brand">
        See who you can book
      </Link>
    </div>
  );
}
