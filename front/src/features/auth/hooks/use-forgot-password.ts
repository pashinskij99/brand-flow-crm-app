import { useMutation } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useForgotPassword as useForgotPasswordMutation } from '../api/auth.queries';
import type { ForgotPasswordDto } from '../types/auth.types';

export function useForgotPassword() {
  const router = useRouter();
  const mutation = useForgotPasswordMutation();

  const forgotPassword = async (data: ForgotPasswordDto) => {
    await mutation.mutateAsync(data);
  };

  return {
    forgotPassword,
    isPending: mutation.isPending,
    error: mutation.error,
    reset: mutation.reset,
  };
}
