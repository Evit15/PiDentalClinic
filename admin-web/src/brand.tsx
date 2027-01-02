import type { ReactNode } from "react";

export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <picture className="brand">
      {compact && (
        <source media="(max-width: 599px)" srcSet="/branding/logo-icon.svg" />
      )}
      <img src="/branding/logo.svg" alt="Pi Dental Clinic" />
    </picture>
  );
}

export function Feedback({ children }: { children: ReactNode }) {
  return (
    <div role="status" aria-atomic="true">
      {children}
    </div>
  );
}
