import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

/* Figma "Buttons": 12px corners, semibold, honey for the one main action, a slate
   outline for the rest, red outline for a destructive one. Heights: 44px by
   default, 52px for `lg`, 36px for `sm` (table rows and the pager). */
const buttonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center rounded-lg border border-transparent bg-clip-padding text-sm font-semibold whitespace-nowrap transition-colors outline-none select-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-card disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      variant: {
        default:
          "bg-action text-action-foreground hover:bg-action-hover active:bg-action-hover disabled:border-transparent disabled:bg-[var(--disabled)] disabled:text-muted-foreground disabled:opacity-100",
        outline:
          "border-input bg-card text-foreground hover:border-foreground hover:bg-accent aria-expanded:border-primary aria-expanded:bg-accent",
        secondary:
          "bg-secondary text-secondary-foreground hover:bg-[color-mix(in_oklch,var(--secondary),white_12%)] aria-expanded:bg-secondary aria-expanded:text-secondary-foreground",
        ghost:
          "hover:bg-accent hover:text-accent-foreground aria-expanded:bg-accent aria-expanded:text-accent-foreground",
        destructive:
          "border-destructive bg-card text-destructive hover:bg-destructive-bg focus-visible:ring-destructive",
        link: "text-primary underline-offset-4 hover:underline",
      },
      // On a phone (`max-md:`) the small sizes get a taller minimum, for a fingertip.
      size: {
        default:
          "h-11 gap-2 max-md:min-h-11 px-4 has-data-[icon=inline-end]:pr-3.5 has-data-[icon=inline-start]:pl-3.5",
        xs: "h-7 gap-1 max-md:min-h-8 rounded-md px-2 text-xs [&_svg:not([class*='size-'])]:size-3",
        sm: "h-9 gap-1.5 max-md:min-h-10 rounded-[10px] px-3 [&_svg:not([class*='size-'])]:size-3.5",
        lg: "h-[52px] gap-2 max-md:min-h-12 px-5 text-base",
        icon: "size-10 max-md:size-11",
        "icon-xs":
          "size-7 max-md:size-8 rounded-md [&_svg:not([class*='size-'])]:size-3",
        "icon-sm": "size-9 max-md:size-10 rounded-[10px]",
        "icon-lg": "size-11",
      },
    },
    defaultVariants: {
      variant: "default",
      size: "default",
    },
  }
)

function Button({
  className,
  variant = "default",
  size = "default",
  ...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>) {
  return (
    <ButtonPrimitive
      data-slot="button"
      data-variant={variant}
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
