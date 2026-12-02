import { Suspense } from "react";
import { ResetPasswordForm } from "@/components/auth/reset-password-form";

export default function ResetPasswordPage() {
  return (
    <Suspense>
      <ResetPasswordForm
        apiBase="/api/auth"
        loginHref="/ctrl/login"
        forgotHref="/ctrl/forgot-password"
      />
    </Suspense>
  );
}
