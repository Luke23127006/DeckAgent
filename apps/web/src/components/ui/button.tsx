import { Slot } from '@radix-ui/react-slot'
import { cva, type VariantProps } from 'class-variance-authority'
import type { ComponentProps } from 'react'
import { cn } from './cn.ts'

/**
 * The button of apps/web/DESIGN.md (Components, Buttons): light glass with a hairline and a 1px lift, 13px text at
 * weight 500, 8px radius, 30px high (44px at 720px and narrower). Hover and press are a translucent overlay, a press
 * scales to 97% in 140ms, and focus is a 2px blue outline. `primary` is the solid blue of the main action, `ghost` has
 * no edge, and `destructive` is red text without an edge. `menu` is a row of a glass menu (15px text, 10px radius,
 * icon and label at the left), and `close` is the round muted close mark of a dialog header.
 */
const buttonVariants = cva(
  [
    'inline-flex min-h-7.5 cursor-pointer items-center justify-center gap-2 whitespace-nowrap rounded-sm border px-3.5 py-1 text-sm font-medium',
    'transition-transform duration-140 ease-(--ease-out) motion-reduce:transition-none active:not-disabled:scale-97',
    '[@media(hover:hover)]:hover:not-disabled:bg-[image:linear-gradient(var(--hover),var(--hover))]',
    'active:not-disabled:bg-[image:linear-gradient(var(--press),var(--press))]',
    'focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-(--legacy-accent)',
    'disabled:cursor-not-allowed disabled:bg-none disabled:text-(--disabled-fg) disabled:shadow-none',
    'narrow:min-h-11',
  ],
  {
    variants: {
      variant: {
        default: 'border-border bg-card text-foreground shadow-lift',
        primary:
          'border-transparent bg-primary text-primary-foreground shadow-lift [--hover:var(--hover-p)] [--press:var(--press-p)]',
        ghost: 'border-transparent bg-transparent text-foreground shadow-none',
        destructive: 'border-transparent bg-transparent text-destructive shadow-none',
        menu: 'min-h-9.5 w-full justify-start gap-3 rounded-md border-transparent bg-transparent px-2.5 py-2 text-left text-base text-foreground shadow-none',
        close:
          'rounded-full border-transparent bg-transparent text-muted-foreground shadow-none hover:not-disabled:text-foreground',
      },
      size: {
        default: '',
        icon: 'size-8 p-0 narrow:size-11',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  },
)

type ButtonProps = ComponentProps<'button'> &
  VariantProps<typeof buttonVariants> & {
    asChild?: boolean
  }

function Button({ className, variant, size, asChild = false, ...props }: ButtonProps) {
  const Component = asChild ? Slot : 'button'
  return <Component data-slot="button" className={cn(buttonVariants({ variant, size, className }))} {...props} />
}

export { Button, buttonVariants }
