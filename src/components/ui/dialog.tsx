"use client"

import * as React from "react"
import { Dialog as DialogPrimitive } from "@base-ui/react/dialog"

import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { XIcon } from "lucide-react"

function Dialog({ ...props }: DialogPrimitive.Root.Props) {
  return <DialogPrimitive.Root data-slot="dialog" {...props} />
}

function DialogTrigger({ ...props }: DialogPrimitive.Trigger.Props) {
  return <DialogPrimitive.Trigger data-slot="dialog-trigger" {...props} />
}

function DialogPortal({ ...props }: DialogPrimitive.Portal.Props) {
  return <DialogPrimitive.Portal data-slot="dialog-portal" {...props} />
}

function DialogClose({ ...props }: DialogPrimitive.Close.Props) {
  return <DialogPrimitive.Close data-slot="dialog-close" {...props} />
}

function DialogOverlay({
  className,
  ...props
}: DialogPrimitive.Backdrop.Props) {
  return (
    <DialogPrimitive.Backdrop
      data-slot="dialog-overlay"
      className={cn(
        // 40% rather than 10%: behind a full-width bottom sheet a 10% scrim reads
        // as a rendering glitch rather than as depth.
        "fixed inset-0 isolate z-50 bg-[#0b1b36]/50 duration-100 data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0",
        className
      )}
      {...props}
    />
  )
}

/**
 * A modal at `md` and up; a bottom sheet (or a full-screen page) on a phone.
 *
 * There is deliberately no `useIsMobile()` branch here. `Sheet` and `Dialog` are
 * the same base-ui primitive — they differ only by className — so the phone form
 * is a *style* of this component, not a different one. Expressing it in CSS
 * means no first-render flash, and no remount that would throw away the state of
 * a long form (SaleForm, NewOrderModal) when the device rotates across the
 * breakpoint.
 *
 * `mobile` picks the phone form:
 *  - `'sheet'` (default) — bottom sheet, height driven by content, capped at 90dvh.
 *  - `'fullscreen'` — edge to edge, full height. For the heavy multi-step forms.
 *
 * Width: the `md:max-w-lg` default is deliberately breakpoint-prefixed. Call
 * sites must override with `md:max-w-*` too — an unprefixed `max-w-*` lands in a
 * different tailwind-merge group, so both would survive and the `md:` default
 * would win inside the media query. (That was exactly the bug here before: a
 * trailing `sm:max-w-sm` silently capped every dialog in the app at 24rem.)
 */
function DialogContent({
  className,
  children,
  showCloseButton = true,
  mobile = "sheet",
  ...props
}: DialogPrimitive.Popup.Props & {
  showCloseButton?: boolean
  mobile?: "sheet" | "fullscreen"
}) {
  return (
    <DialogPortal>
      <DialogOverlay />
      <DialogPrimitive.Popup
        data-slot="dialog-content"
        data-mobile={mobile}
        className={cn(
          // `overscroll-contain`: a drag past the end of the sheet stops here
          // instead of scrolling the page behind it (iOS chains it otherwise).
          "fixed z-50 grid w-full gap-4 overflow-y-auto overscroll-contain bg-popover p-4 text-sm text-popover-foreground shadow-(--shadow-pop) md:p-6 duration-100 outline-none",
          // Phone form.
          //
          // `--kb` is the height of the on-screen keyboard (0 without one), kept
          // up to date by KeyboardInset. iOS does not shrink the layout viewport
          // for its keyboard, so a sheet pinned to `bottom-0` kept its Save and
          // Cancel buttons underneath it; lifting the sheet by `--kb` and
          // capping its height to what is left puts the whole thing — fields
          // and buttons — in the visible part of the screen.
          mobile === "sheet"
            ? "inset-x-0 bottom-(--kb,0px) max-h-[min(90dvh,calc(100dvh-var(--kb,0px)-0.5rem))] rounded-t-2xl pb-[calc(1rem+env(safe-area-inset-bottom))]"
            // The home-indicator inset is a transparent BORDER here, not
            // padding. Several full-screen dialogs pass `p-0` to lay out their
            // own header and footer, and that removed a padding-based inset —
            // leaving their action bar on top of the iPhone home indicator. A
            // border survives `p-0`, and the background still paints under it.
            //
            // `--vv-top`: Chrome pans the visual viewport to reveal a focused
            // field, which left a `top-0` page with its header and close button
            // above the visible area. Following the pan keeps the dialog on
            // exactly the part of the screen that can be seen.
            : "inset-x-0 top-(--vv-top,0px) bottom-(--kb,0px) rounded-none border-b-[length:env(safe-area-inset-bottom)] border-transparent",
          // md and up: the centred modal. Centred in, and capped to, what the
          // keyboard leaves — on a tablet the keyboard otherwise covered the
          // lower half of the modal, footer included. With no keyboard `--kb`
          // is unset and both expressions reduce to the plain 50% / 90dvh.
          "md:top-[calc(var(--vv-top,0px)+(100dvh-var(--kb,0px))/2)] md:right-auto md:bottom-auto md:left-1/2 md:h-auto md:max-h-[min(90dvh,calc(100dvh-var(--kb,0px)-1rem))] md:max-w-lg md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-2xl md:border-b-0 md:pb-6",
          // Slides up from the bottom on a phone, zooms in place on a desktop.
          "data-open:animate-in data-open:fade-in-0 data-open:slide-in-from-bottom-4 data-closed:animate-out data-closed:fade-out-0 data-closed:slide-out-to-bottom-4",
          "md:data-open:slide-in-from-bottom-0 md:data-open:zoom-in-95 md:data-closed:slide-out-to-bottom-0 md:data-closed:zoom-out-95",
          className
        )}
        {...props}
      >
        {/* Grab handle — the affordance that says "this sheet drags down". */}
        {mobile === "sheet" && (
          <div
            aria-hidden
            className="mx-auto -mt-1 h-1 w-10 shrink-0 rounded-full bg-border md:hidden"
          />
        )}
        {children}
        {showCloseButton && (
          <DialogPrimitive.Close
            data-slot="dialog-close"
            render={
              <Button
                variant="ghost"
                // 40px on a phone: the 28px desktop size is under a fingertip.
                className="absolute top-2 right-2 max-md:size-11 md:top-4 md:right-4"
                size="icon-sm"
              />
            }
          >
            <XIcon
            />
            <span className="sr-only">Close</span>
          </DialogPrimitive.Close>
        )}
      </DialogPrimitive.Popup>
    </DialogPortal>
  )
}

function DialogHeader({ className, ...props }: React.ComponentProps<"div">) {
  return (
    <div
      data-slot="dialog-header"
      className={cn("flex flex-col gap-2", className)}
      {...props}
    />
  )
}

function DialogFooter({
  className,
  showCloseButton = false,
  children,
  ...props
}: React.ComponentProps<"div"> & {
  showCloseButton?: boolean
}) {
  return (
    <div
      data-slot="dialog-footer"
      className={cn(
        "-mx-4 flex flex-col-reverse gap-3 border-t bg-popover p-4 sm:flex-row sm:justify-end md:-mx-6 md:px-6",
        // Cancels the popup's own bottom padding so the bar reaches the edge,
        // then re-adds it inside — otherwise the buttons sit under the iOS home
        // indicator on a sheet.
        "-mb-[calc(1rem+env(safe-area-inset-bottom))] pb-[calc(1rem+env(safe-area-inset-bottom))]",
        "md:-mb-6 md:rounded-b-2xl md:pb-4",
        className
      )}
      {...props}
    >
      {children}
      {showCloseButton && (
        <DialogPrimitive.Close render={<Button variant="outline" />}>
          Close
        </DialogPrimitive.Close>
      )}
    </div>
  )
}

function DialogTitle({ className, ...props }: DialogPrimitive.Title.Props) {
  return (
    <DialogPrimitive.Title
      data-slot="dialog-title"
      className={cn(
        "pr-10 font-heading text-xl leading-7 font-bold",
        className
      )}
      {...props}
    />
  )
}

function DialogDescription({
  className,
  ...props
}: DialogPrimitive.Description.Props) {
  return (
    <DialogPrimitive.Description
      data-slot="dialog-description"
      className={cn(
        "text-sm text-muted-foreground *:[a]:underline *:[a]:underline-offset-3 *:[a]:hover:text-foreground",
        className
      )}
      {...props}
    />
  )
}

export {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogOverlay,
  DialogPortal,
  DialogTitle,
  DialogTrigger,
}
