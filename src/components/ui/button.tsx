import { Button as ButtonPrimitive } from "@base-ui/react/button"
import { cva, type VariantProps } from "class-variance-authority"

import { cn } from "@/lib/utils"

const buttonVariants = cva(
  "group/button inline-flex shrink-0 items-center justify-center rounded-lg border border-transparent bg-clip-padding text-sm font-medium whitespace-nowrap transition-all outline-none select-none focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50 active:not-aria-[haspopup]:translate-y-px disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20 dark:aria-invalid:border-destructive/50 dark:aria-invalid:ring-destructive/40 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-4",
  {
    variants: {
      // `max-md:` = the phone redesign. Filled buttons become pills; the primary
      // one paints the accent gradient and its glow (--mb-primary-grad /
      // --mb-primary-glow, light mode only — dark keeps the flat fill). Outline
      // turns white by re-pointing --background at --card rather than by a
      // bg-* class, so a call site's own background (bg-transparent on a dark
      // band) still replaces it through tailwind-merge.
      //
      // `md:dark:` = Midnight Violet (desktop and tablet, the default dark
      // theme): pills. The primary keeps its fill colour (a call site's
      // bg-emerald-600 stays green) and gets a white top sheen as a background
      // IMAGE over it, plus a glow in the accent. Outline gets a lavender
      // hairline on a faint accent wash.
      variant: {
        default:
          "bg-primary text-primary-foreground hover:bg-primary/80 md:dark:rounded-full md:dark:bg-[image:linear-gradient(180deg,rgba(255,255,255,0.18)_0%,rgba(255,255,255,0)_65%)] md:dark:shadow-[0_8px_22px_-8px_color-mix(in_oklab,var(--primary)_80%,transparent),inset_0_1px_0_rgba(255,255,255,0.25)] max-md:rounded-full max-md:bg-[image:var(--mb-primary-grad)] max-md:font-semibold max-md:shadow-(--mb-primary-glow)",
        outline:
          "md:dark:rounded-full md:dark:border-[color-mix(in_oklab,var(--primary)_45%,transparent)] md:dark:bg-primary/5 md:dark:hover:bg-primary/15 max-md:rounded-full max-md:not-dark:[--background:var(--card)] max-md:not-dark:shadow-[0_4px_12px_rgba(23,26,53,0.06)] border-border bg-background hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:border-input dark:bg-input/30 dark:hover:bg-input/50",
        secondary:
          "md:dark:rounded-full max-md:rounded-full bg-secondary text-secondary-foreground hover:bg-[color-mix(in_oklch,var(--secondary),var(--foreground)_5%)] aria-expanded:bg-secondary aria-expanded:text-secondary-foreground",
        ghost:
          "hover:bg-muted hover:text-foreground aria-expanded:bg-muted aria-expanded:text-foreground dark:hover:bg-muted/50",
        destructive:
          "md:dark:rounded-full max-md:rounded-full bg-destructive/10 text-destructive hover:bg-destructive/20 focus-visible:border-destructive/40 focus-visible:ring-destructive/20 dark:bg-destructive/20 dark:hover:bg-destructive/30 dark:focus-visible:ring-destructive/40",
        link: "text-primary underline-offset-4 hover:underline",
      },
      // Phone sizes (`max-md:`). The desktop heights — 24 to 36px — are sized for a
      // mouse pointer; under a fingertip they are the buttons people miss. Below
      // the `md` breakpoint each size gets a taller minimum (32 to 44px). It is a
      // MINIMUM, so a call site that already asks for more (`h-11`) keeps it.
      size: {
        default:
          "h-8 gap-1.5 px-2.5 max-md:min-h-10 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2",
        xs: "h-6 gap-1 max-md:min-h-8 rounded-[min(var(--radius-md),10px)] px-2 text-xs in-data-[slot=button-group]:rounded-lg has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3",
        sm: "h-7 gap-1 max-md:min-h-9 rounded-[min(var(--radius-md),12px)] px-2.5 text-[0.8rem] in-data-[slot=button-group]:rounded-lg has-data-[icon=inline-end]:pr-1.5 has-data-[icon=inline-start]:pl-1.5 [&_svg:not([class*='size-'])]:size-3.5",
        lg: "h-9 gap-1.5 px-2.5 max-md:min-h-11 has-data-[icon=inline-end]:pr-2 has-data-[icon=inline-start]:pl-2",
        icon: "size-8 max-md:size-10",
        "icon-xs":
          "size-6 max-md:size-8 rounded-[min(var(--radius-md),10px)] in-data-[slot=button-group]:rounded-lg [&_svg:not([class*='size-'])]:size-3",
        "icon-sm":
          "size-7 max-md:size-9 rounded-[min(var(--radius-md),12px)] in-data-[slot=button-group]:rounded-lg",
        "icon-lg": "size-9 max-md:size-11",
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
      className={cn(buttonVariants({ variant, size, className }))}
      {...props}
    />
  )
}

export { Button, buttonVariants }
