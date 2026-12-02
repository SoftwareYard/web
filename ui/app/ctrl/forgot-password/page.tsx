import { ForgotPasswordForm } from "@/components/auth/forgot-password-form";

export default function ForgotPasswordPage() {
  return <ForgotPasswordForm apiBase="/api/auth" loginHref="/ctrl/login" />;
}
