import { LoginScene } from '@/components/auth/LoginScene';

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return <LoginScene>{children}</LoginScene>;
}
