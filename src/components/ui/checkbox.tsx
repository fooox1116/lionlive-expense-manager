"use client"

import * as React from "react"
import { cn } from "@/lib/utils"
import { CheckIcon } from "lucide-react"

interface CheckboxProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, "type"> {
  onCheckedChange?: (checked: boolean) => void
}

const Checkbox = React.forwardRef<HTMLInputElement, CheckboxProps>(
  ({ className, checked, onCheckedChange, ...props }, ref) => {
    return (
      <label
        data-slot="checkbox"
        className={cn(
          "relative inline-flex size-4 shrink-0 cursor-pointer items-center justify-center rounded-sm border border-input shadow-xs transition-colors focus-within:border-ring focus-within:ring-3 focus-within:ring-ring/50",
          checked && "border-primary bg-primary text-primary-foreground",
          props.disabled && "cursor-not-allowed opacity-50",
          className
        )}
      >
        <input
          type="checkbox"
          ref={ref}
          checked={checked}
          onChange={(e) => onCheckedChange?.(e.target.checked)}
          className="absolute inset-0 size-full cursor-pointer opacity-0"
          {...props}
        />
        {checked && <CheckIcon className="size-3" />}
      </label>
    )
  }
)

Checkbox.displayName = "Checkbox"

export { Checkbox }
