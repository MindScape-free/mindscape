
import * as React from "react"
import { Slot } from "@radix-ui/react-slot"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

const buttonVariants = cva(
  "inline-flex items-center justify-center whitespace-nowrap rounded-xl text-sm font-medium ring-offset-background transition-all duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 select-none clay-btn",
  {
    variants: {
      variant: {
        default: "clay-btn-primary text-white hover:text-white",
        destructive:
          "bg-gradient-to-br from-red-500 to-red-800 text-white border border-red-400/30 shadow-[inset_2px_2px_4px_rgba(255,255,255,0.35),inset_-3px_-3px_8px_rgba(0,0,0,0.5),0_10px_24px_-6px_rgba(239,68,68,0.5)] hover:from-red-400 hover:to-red-700",
        outline:
          "border border-white/15 bg-white/[0.04] shadow-[inset_1.5px_1.5px_3px_rgba(255,255,255,0.15),inset_-2px_-2px_5px_rgba(0,0,0,0.5)] hover:bg-white/[0.08] hover:text-white",
        secondary:
          "bg-white/[0.08] text-zinc-100 shadow-[inset_2px_2px_4px_rgba(255,255,255,0.2),inset_-3px_-3px_6px_rgba(0,0,0,0.5),0_6px_14px_-3px_rgba(0,0,0,0.5)] hover:bg-white/[0.12]",
        ghost: "hover:bg-white/[0.08] hover:text-white",
        link: "text-primary underline-offset-4 hover:underline",
      },
      size: {
        default: "h-10 px-4 py-2",
        sm: "h-9 rounded-lg px-3",
        lg: "h-11 rounded-xl px-8",
        icon: "h-10 w-10",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean
}

const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : "button"
    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        {...props}
      />
    )
  }
)
Button.displayName = "Button"

export { Button, buttonVariants }
