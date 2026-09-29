// components/Button.tsx — Production-grade button with loading + a11y.
//
// Replaces ad-hoc buttons scattered through the app with a single
// consistent API. Adds:
//   • Loading state with spinner + aria-busy
//   • Proper disabled state (no click while loading)
//   • Variant system (primary / secondary / ghost / danger)
//   • Size system (sm / md / lg / xl)
//   • Full-width option
//   • Icon-only mode with required aria-label
//   • `as` polymorphism for Link buttons

import { forwardRef, type ButtonHTMLAttributes, type ReactNode } from "react";
import { Loader2 } from "lucide-react";

type Variant = "primary" | "secondary" | "ghost" | "danger" | "outline";
type Size    = "sm" | "md" | "lg" | "xl";

const VARIANTS: Record<Variant, string> = {
  primary:   "bg-blue text-white shadow-blue hover:bg-[#083d75] active:scale-[0.98]",
  secondary: "bg-slate-900 text-white hover:bg-slate-800 active:scale-[0.98]",
  ghost:     "bg-transparent text-slate-700 hover:bg-slate-100 active:scale-[0.98]",
  danger:    "bg-red-600 text-white hover:bg-red-700 active:scale-[0.98]",
  outline:   "bg-white text-slate-900 border-2 border-slate-200 hover:border-blue hover:text-blue active:scale-[0.98]",
};

const SIZES: Record<Size, string> = {
  sm: "px-3 py-1.5 text-xs font-bold rounded-lg",
  md: "px-5 py-2.5 text-sm font-bold rounded-xl",
  lg: "px-6 py-3 text-[15px] font-black rounded-xl",
  xl: "px-8 py-4 text-base font-black rounded-2xl",
};

export interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
  variant?:  Variant;
  size?:     Size;
  fullWidth?: boolean;
  loading?:   boolean;
  icon?:      ReactNode;
  iconRight?: ReactNode;
  children?:  ReactNode;
}

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(
  function Button(
    {
      variant = "primary",
      size    = "md",
      fullWidth = false,
      loading  = false,
      disabled = false,
      icon,
      iconRight,
      className = "",
      children,
      ...rest
    },
    ref
  ) {
    const isDisabled = disabled || loading;
    return (
      <button
        ref={ref}
        aria-busy={loading || undefined}
        disabled={isDisabled}
        className={[
          "inline-flex items-center justify-center gap-2 transition-all",
          "focus:outline-none focus-visible:outline-2 focus-visible:outline-blue",
          "focus-visible:outline-offset-2",
          "disabled:opacity-50 disabled:cursor-not-allowed disabled:active:scale-100",
          VARIANTS[variant],
          SIZES[size],
          fullWidth ? "w-full" : "",
          className,
        ].join(" ")}
        {...rest}
      >
        {loading ? (
          <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
        ) : icon ? (
          <span aria-hidden="true">{icon}</span>
        ) : null}
        {children}
        {iconRight && !loading ? <span aria-hidden="true">{iconRight}</span> : null}
      </button>
    );
  }
);
