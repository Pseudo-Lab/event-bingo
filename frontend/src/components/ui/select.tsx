import type { SelectHTMLAttributes } from "react";
import { cn } from "../../lib/utils";

type SelectProps = SelectHTMLAttributes<HTMLSelectElement>;

export const Select = ({ className, children, ...props }: SelectProps) => {
  return (
    <div className="relative w-full">
      <select
        className={cn(
          "flex h-11 w-full appearance-none rounded-xl border border-[#c8dbd1] bg-white py-2 pl-4 pr-10 text-base sm:text-sm font-medium text-[#10241d] shadow-[0_1px_2px_rgba(16,56,42,0.03)] transition-colors focus-visible:border-[#0f7a53] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0f7a53]/20 disabled:cursor-not-allowed disabled:bg-[#f2f6f3] disabled:text-[#5c726a]",
          className
        )}
        {...props}
      >
        {children}
      </select>
      <svg
        viewBox="0 0 20 20"
        fill="none"
        stroke="currentColor"
        strokeWidth={1.8}
        className="pointer-events-none absolute right-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[#435b52]"
        aria-hidden="true"
      >
        <path d="m6 8 4 4 4-4" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </div>
  );
};
