import VerifyEmailClient from './_client';
import { Suspense } from 'react';

export const metadata = {
  robots: 'noindex',
};

export default function VerifyEmailPage() {
  return (
    <Suspense fallback={<div>Перевіряємо…</div>}>
      <VerifyEmailClient />
    </Suspense>
  );
}
