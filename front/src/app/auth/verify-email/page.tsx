import VerifyEmailClient from './_client';
import { Suspense } from 'react';

export const metadata = {
  robots: 'noindex',
};

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={<div>Verifying…</div>}>
      <VerifyEmailClient />
    </Suspense>
  );
}
