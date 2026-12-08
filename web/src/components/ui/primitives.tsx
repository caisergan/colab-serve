import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { Switch as SwitchPrimitive, Tabs as TabsPrimitive } from "radix-ui";
import { cn } from "@/lib/utils";

/* --------------------------------- Button -------------------------------- */
const buttonVariants = cva(
  "inline-flex items-center justify-center gap-1.5 whitespace-nowrap rounded-md text-xs font-medium transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-brand/50 disabled:pointer-events-none disabled:opacity-45 cursor-pointer select-none",
  {
    variants: {
      variant: {
        primary:
          "bg-accent-brand text-accent-brand-foreground hover:bg-accent-brand/90 active:bg-accent-brand/85",
        secondary:
          "bg-muted text-foreground border border-border hover:bg-card-elevated hover:border-border-strong",
        outline:
          "border border-border bg-transparent text-foreground hover:bg-muted/70 hover:border-border-strong",
        ghost: "text-muted-foreground hover:bg-muted/70 hover:text-foreground",
        destructive:
          "border border-destructive/35 bg-destructive/12 text-destructive hover:bg-destructive/20",
      },
      size: {
        xs: "h-6 px-2 text-[11px]",
        sm: "h-7.5 px-2.5 text-xs",
        md: "h-8.5 px-3.5 text-xs",
        icon: "h-7.5 w-7.5 p-0",
      },
    },
    defaultVariants: {
      variant: "secondary",
      size: "sm",
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, ...props }, ref) => (
    <button
      ref={ref}
      className={cn(buttonVariants({ variant, size }), className)}
      {...props}
    />
  )
);
Button.displayName = "Button";

/* ---------------------------------- Badge -------------------------------- */
const badgeVariants = cva(
  "inline-flex items-center gap-1.5 rounded-sm border px-1.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wider whitespace-nowrap",
  {
    variants: {
      variant: {
        default: "border-border bg-muted/70 text-foreground",
        outline: "border-border bg-transparent text-muted-foreground",
        brand: "border-accent-brand/35 bg-accent-brand/14 text-accent-brand",
        success: "border-success/30 bg-success/12 text-success",
        warning: "border-warning/35 bg-warning/12 text-warning",
        destructive: "border-destructive/35 bg-destructive/12 text-destructive",
      },
    },
    defaultVariants: {
      variant: "default",
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLSpanElement>,
    VariantProps<typeof badgeVariants> {
  dot?: "success" | "warning" | "destructive" | "brand" | "muted";
  pulse?: boolean;
}

const DOT_COLORS = {
  success: "bg-success",
  warning: "bg-warning",
  destructive: "bg-destructive",
  brand: "bg-accent-brand",
  muted: "bg-muted-foreground",
} as const;

export function Badge({
  className,
  variant,
  dot,
  pulse = false,
  children,
  ...props
}: BadgeProps) {
  return (
    <span className={cn(badgeVariants({ variant }), className)} {...props}>
      {dot && (
        <span className="relative flex h-1.5 w-1.5 shrink-0">
          {pulse && (
            <span
              className={cn(
                "absolute inline-flex h-full w-full animate-ping rounded-full opacity-70",
                DOT_COLORS[dot]
              )}
            />
          )}
          <span
            className={cn(
              "relative inline-flex h-1.5 w-1.5 rounded-full",
              DOT_COLORS[dot]
            )}
          />
        </span>
      )}
      {children}
    </span>
  );
}

/* --------------------------------- Switch -------------------------------- */
export function Switch({
  className,
  ...props
}: React.ComponentPropsWithoutRef<typeof SwitchPrimitive.Root>) {
  return (
    <SwitchPrimitive.Root
      className={cn(
        "peer inline-flex h-5 w-9 shrink-0 cursor-pointer items-center rounded-full border border-border bg-muted transition-colors duration-150 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-brand/50 disabled:cursor-not-allowed disabled:opacity-50 data-[state=checked]:border-accent-brand/60 data-[state=checked]:bg-accent-brand",
        className
      )}
      {...props}
    >
      <SwitchPrimitive.Thumb
        className={cn(
          "pointer-events-none block h-3.5 w-3.5 rounded-full bg-foreground shadow-xs transition-transform duration-150 data-[state=checked]:translate-x-4 data-[state=checked]:bg-accent-brand-foreground data-[state=unchecked]:translate-x-0.5"
        )}
      />
    </SwitchPrimitive.Root>
  );
}

/* ---------------------------------- Input -------------------------------- */
export const Input = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(({ className, ...props }, ref) => (
  <input
    ref={ref}
    className={cn(
      "flex h-8 w-full rounded-md border border-border bg-background px-2.5 py-1 text-xs text-foreground placeholder:text-muted-foreground/70 transition-colors duration-150 focus-visible:border-accent-brand/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-brand/25 disabled:cursor-not-allowed disabled:opacity-50",
      className
    )}
    {...props}
  />
));
Input.displayName = "Input";

/* ----------------------------- Native Select ----------------------------- */
export const Select = React.forwardRef<
  HTMLSelectElement,
  React.SelectHTMLAttributes<HTMLSelectElement>
>(({ className, ...props }, ref) => (
  <select
    ref={ref}
    className={cn(
      "flex h-8 w-full rounded-md border border-border bg-background py-1 pl-2.5 pr-7 text-xs text-foreground transition-colors duration-150 focus-visible:border-accent-brand/60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-brand/25 disabled:cursor-not-allowed disabled:opacity-50",
      className
    )}
    {...props}
  />
));
Select.displayName = "Select";

/* ---------------------------------- Tabs --------------------------------- */
export const Tabs = TabsPrimitive.Root;

export function TabsList({
  className,
  ...props
}: React.ComponentPropsWithoutRef<typeof TabsPrimitive.List>) {
  return (
    <TabsPrimitive.List
      className={cn(
        "inline-flex items-center gap-1 rounded-md border border-border bg-sidebar p-0.5 text-muted-foreground",
        className
      )}
      {...props}
    />
  );
}

export function TabsTrigger({
  className,
  ...props
}: React.ComponentPropsWithoutRef<typeof TabsPrimitive.Trigger>) {
  return (
    <TabsPrimitive.Trigger
      className={cn(
        "inline-flex items-center justify-center gap-1.5 rounded-sm px-2.5 py-1 text-xs font-medium whitespace-nowrap transition-colors duration-150 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-brand/40 data-[state=active]:bg-card-elevated data-[state=active]:text-foreground cursor-pointer",
        className
      )}
      {...props}
    />
  );
}

export const TabsContent = TabsPrimitive.Content;

/* -------------------------------- Skeleton ------------------------------- */
export function Skeleton({ className }: { className?: string }) {
  return <div className={cn("animate-pulse rounded-md bg-muted/70", className)} />;
}

/* ------------------------------- Separator ------------------------------- */
export function Separator({ className }: { className?: string }) {
  return <div role="separator" className={cn("h-px w-full bg-border", className)} />;
}
