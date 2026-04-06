"use client";

import * as React from "react";
import * as MenuPrimitive from "@radix-ui/react-menu";
import { Check, ChevronRight } from "lucide-react";

import { cn } from "@/lib/utils";

const Menu = MenuPrimitive.Root;
const MenuPortal = MenuPrimitive.Portal;
const MenuAnchor = MenuPrimitive.Anchor;
const MenuGroup = MenuPrimitive.Group;
const MenuSeparator = React.forwardRef<
  React.ElementRef<typeof MenuPrimitive.Separator>,
  React.ComponentPropsWithoutRef<typeof MenuPrimitive.Separator>
>(({ className, ...props }, ref) => (
  <MenuPrimitive.Separator
    ref={ref}
    className={cn("-mx-1 my-1 h-px bg-slate-200", className)}
    {...props}
  />
));
MenuSeparator.displayName = MenuPrimitive.Separator.displayName;

const MenuContent = React.forwardRef<
  React.ElementRef<typeof MenuPrimitive.Content>,
  React.ComponentPropsWithoutRef<typeof MenuPrimitive.Content>
>(({ className, sideOffset = 8, align = "start", ...props }, ref) => (
  <MenuPortal>
    <MenuPrimitive.Content
      ref={ref}
      sideOffset={sideOffset}
      align={align}
      className={cn(
        "z-[120] min-w-[220px] overflow-hidden rounded-2xl border border-slate-200 bg-white p-1.5 text-slate-900 shadow-[0_24px_60px_-28px_rgba(15,23,42,0.55)] outline-none animate-in fade-in zoom-in-95 duration-150",
        className,
      )}
      {...props}
    />
  </MenuPortal>
));
MenuContent.displayName = MenuPrimitive.Content.displayName;

const MenuLabel = React.forwardRef<
  React.ElementRef<typeof MenuPrimitive.Label>,
  React.ComponentPropsWithoutRef<typeof MenuPrimitive.Label>
>(({ className, ...props }, ref) => (
  <MenuPrimitive.Label
    ref={ref}
    className={cn(
      "px-3 py-2 text-[11px] font-semibold uppercase tracking-[0.08em] text-slate-500",
      className,
    )}
    {...props}
  />
));
MenuLabel.displayName = MenuPrimitive.Label.displayName;

const MenuItem = React.forwardRef<
  React.ElementRef<typeof MenuPrimitive.Item>,
  React.ComponentPropsWithoutRef<typeof MenuPrimitive.Item> & {
    inset?: boolean;
    shortcut?: string;
  }
>(({ className, inset, shortcut, children, ...props }, ref) => (
  <MenuPrimitive.Item
    ref={ref}
    className={cn(
      "relative flex cursor-default select-none items-center gap-2 rounded-xl px-3 py-2.5 text-sm font-medium text-slate-700 outline-none transition",
      "focus:bg-slate-100 focus:text-slate-950 data-[disabled]:pointer-events-none data-[disabled]:opacity-45",
      inset && "pl-8",
      className,
    )}
    {...props}
  >
    <span className="flex min-w-0 flex-1 items-center gap-2">{children}</span>
    {shortcut ? (
      <span className="shrink-0 text-[11px] font-medium text-slate-400">
        {shortcut}
      </span>
    ) : null}
  </MenuPrimitive.Item>
));
MenuItem.displayName = MenuPrimitive.Item.displayName;

const MenuCheckboxItem = React.forwardRef<
  React.ElementRef<typeof MenuPrimitive.CheckboxItem>,
  React.ComponentPropsWithoutRef<typeof MenuPrimitive.CheckboxItem>
>(({ className, children, checked, ...props }, ref) => (
  <MenuPrimitive.CheckboxItem
    ref={ref}
    className={cn(
      "relative flex cursor-default select-none items-center rounded-xl py-2.5 pl-8 pr-3 text-sm font-medium text-slate-700 outline-none transition",
      "focus:bg-slate-100 focus:text-slate-950 data-[disabled]:pointer-events-none data-[disabled]:opacity-45",
      className,
    )}
    checked={checked}
    {...props}
  >
    <span className="absolute left-3 flex h-3.5 w-3.5 items-center justify-center">
      <MenuPrimitive.ItemIndicator>
        <Check className="h-4 w-4" />
      </MenuPrimitive.ItemIndicator>
    </span>
    {children}
  </MenuPrimitive.CheckboxItem>
));
MenuCheckboxItem.displayName = MenuPrimitive.CheckboxItem.displayName;

const MenuSub = MenuPrimitive.Sub;

const MenuSubTrigger = React.forwardRef<
  React.ElementRef<typeof MenuPrimitive.SubTrigger>,
  React.ComponentPropsWithoutRef<typeof MenuPrimitive.SubTrigger> & {
    inset?: boolean;
  }
>(({ className, inset, children, ...props }, ref) => (
  <MenuPrimitive.SubTrigger
    ref={ref}
    className={cn(
      "flex cursor-default select-none items-center rounded-xl px-3 py-2.5 text-sm font-medium text-slate-700 outline-none transition",
      "focus:bg-slate-100 focus:text-slate-950 data-[state=open]:bg-slate-100",
      inset && "pl-8",
      className,
    )}
    {...props}
  >
    <span className="flex min-w-0 flex-1 items-center gap-2">{children}</span>
    <ChevronRight className="ml-2 h-4 w-4 text-slate-400" />
  </MenuPrimitive.SubTrigger>
));
MenuSubTrigger.displayName = MenuPrimitive.SubTrigger.displayName;

const MenuSubContent = React.forwardRef<
  React.ElementRef<typeof MenuPrimitive.SubContent>,
  React.ComponentPropsWithoutRef<typeof MenuPrimitive.SubContent>
>(({ className, ...props }, ref) => (
  <MenuPrimitive.SubContent
    ref={ref}
    className={cn(
      "z-[120] min-w-[200px] overflow-hidden rounded-2xl border border-slate-200 bg-white p-1.5 text-slate-900 shadow-[0_24px_60px_-28px_rgba(15,23,42,0.55)] outline-none animate-in fade-in zoom-in-95 duration-150",
      className,
    )}
    {...props}
  />
));
MenuSubContent.displayName = MenuPrimitive.SubContent.displayName;

export {
  Menu,
  MenuAnchor,
  MenuCheckboxItem,
  MenuContent,
  MenuGroup,
  MenuItem,
  MenuLabel,
  MenuSeparator,
  MenuSub,
  MenuSubContent,
  MenuSubTrigger,
};
