"use client";

import { CalendarDays } from "lucide-react";
import type { InputHTMLAttributes } from "react";
import { inputClass } from "./primitives";

/**
 * A date box with a clear calendar icon: tapping anywhere on the box opens the calendar (Safari on iPhone hides
 * the browser's own icon, and in Chrome it was a small grey mark at the edge). `boxClassName` sizes the box.
 */
export function DateInput({ className, boxClassName = "", ...props }: Omit<InputHTMLAttributes<HTMLInputElement>, "type"> & { boxClassName?: string }) {
  return (
    <span className={`date-input relative block min-w-0 ${boxClassName}`}>
      <input
        {...props}
        type="date"
        className={`${className ?? inputClass} w-full pr-9`}
        onClick={(e) => {
          props.onClick?.(e);
          // Opens the calendar where the browser allows it (it may refuse, e.g. inside a frame).
          try {
            e.currentTarget.showPicker?.();
          } catch {}
        }}
      />
      <CalendarDays className="date-input-icon pointer-events-none absolute right-3 top-1/2 h-4 w-4 -translate-y-1/2 text-brand" aria-hidden />
    </span>
  );
}
