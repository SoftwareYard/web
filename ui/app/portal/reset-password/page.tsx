import { Suspense } from "react";
import { ResetPasswordForm } from "@/components/auth/reset-password-form";

export default function ResetPasswordPage() {
  return (
    <Suspense>
      <ResetPasswordForm
        apiBase="/api/portal-auth"
        loginHref="/portal/login"
        forgotHref="/portal/forgot-password"
      />
    </Suspense>
  );
}
