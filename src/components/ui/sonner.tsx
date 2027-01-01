"use client"

import { useTheme } from "@/providers/ThemeProvider"
import { Toaster as Sonner, type ToasterProps } from "sonner"
import { CircleCheckIcon, InfoIcon, TriangleAlertIcon, OctagonXIcon, Loader2Icon } from "lucide-react"

const Toaster = ({ ...props }: ToasterProps) => {
  const { theme } = useTheme()

  return (
    <Sonner
      theme={theme as ToasterProps["theme"]}
      className="toaster group"
      icons={{
        success: (
          <CircleCheckIcon className="size-5 text-[#ffc64d]" />
        ),
        info: (
          <InfoIcon className="size-5 text-[#a9c6f0]" />
        ),
        warning: (
          <TriangleAlertIcon className="size-5 text-[#ffc64d]" />
        ),
        error: (
          <OctagonXIcon className="size-5 text-[#ff8f7a]" />
        ),
        loading: (
          <Loader2Icon className="size-4 animate-spin" />
        ),
      }}
      style={
        {
          "--normal-bg": "#12284c",
          "--normal-text": "#ffffff",
          "--normal-border": "#12284c",
          "--border-radius": "var(--radius)",
        } as React.CSSProperties
      }
      toastOptions={{
        classNames: {
          toast: "cn-toast",
          description: "text-[#d3e1f4]!",
        },
      }}
      {...props}
    />
  )
}

export { Toaster }
