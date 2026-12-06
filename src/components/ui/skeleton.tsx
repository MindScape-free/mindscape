import { cn } from "@/lib/utils"

function Skeleton({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        "animate-pulse rounded-xl bg-white/[0.06] shadow-[inset_2px_2px_5px_rgba(0,0,0,0.5),inset_-1.5px_-1.5px_4px_rgba(255,255,255,0.05)]",
        className
      )}
      {...props}
    />
  )
}

export { Skeleton }
