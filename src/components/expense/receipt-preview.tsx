"use client"

import * as React from "react"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { ZoomInIcon, ZoomOutIcon, RotateCwIcon, MaximizeIcon } from "lucide-react"

interface ReceiptPreviewProps {
  imageUrl: string
  mimeType: string
  className?: string
}

function ReceiptPreview({ imageUrl, mimeType, className }: ReceiptPreviewProps) {
  const [zoom, setZoom] = React.useState(1)
  const [rotation, setRotation] = React.useState(0)
  const containerRef = React.useRef<HTMLDivElement>(null)

  const isPdf = mimeType === "application/pdf"

  function handleZoomIn() {
    setZoom((prev) => Math.min(prev + 0.25, 3))
  }

  function handleZoomOut() {
    setZoom((prev) => Math.max(prev - 0.25, 0.25))
  }

  function handleRotate() {
    setRotation((prev) => (prev + 90) % 360)
  }

  function handleReset() {
    setZoom(1)
    setRotation(0)
  }

  return (
    <div className={cn("flex flex-col gap-2", className)}>
      {/* Toolbar */}
      <div className="flex items-center gap-1">
        <Button
          type="button"
          variant="outline"
          size="icon-sm"
          onClick={handleZoomOut}
          disabled={zoom <= 0.25}
          title="Zoom out"
        >
          <ZoomOutIcon />
        </Button>
        <span className="min-w-[3.5rem] text-center text-xs text-muted-foreground">
          {Math.round(zoom * 100)}%
        </span>
        <Button
          type="button"
          variant="outline"
          size="icon-sm"
          onClick={handleZoomIn}
          disabled={zoom >= 3}
          title="Zoom in"
        >
          <ZoomInIcon />
        </Button>
        {!isPdf && (
          <Button
            type="button"
            variant="outline"
            size="icon-sm"
            onClick={handleRotate}
            title="Rotate"
          >
            <RotateCwIcon />
          </Button>
        )}
        <Button
          type="button"
          variant="outline"
          size="icon-sm"
          onClick={handleReset}
          title="Reset view"
        >
          <MaximizeIcon />
        </Button>
      </div>

      {/* Preview container */}
      <div
        ref={containerRef}
        className="relative overflow-auto rounded-lg border bg-muted/30"
        style={{ maxHeight: "500px" }}
      >
        {isPdf ? (
          <object
            data={imageUrl}
            type="application/pdf"
            className="h-[500px] w-full"
            style={{
              transform: `scale(${zoom})`,
              transformOrigin: "top left",
            }}
          >
            <div className="flex h-[500px] flex-col items-center justify-center gap-2 p-4 text-center">
              <p className="text-sm text-muted-foreground">
                PDF preview not available in this browser.
              </p>
              <a
                href={imageUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="text-sm text-primary underline underline-offset-2 hover:text-primary/80"
              >
                Open PDF in new tab
              </a>
            </div>
          </object>
        ) : (
          <div className="flex items-center justify-center p-4">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src={imageUrl}
              alt="Receipt preview"
              className="max-w-full transition-transform duration-200"
              style={{
                transform: `scale(${zoom}) rotate(${rotation}deg)`,
                transformOrigin: "center center",
              }}
              draggable={false}
            />
          </div>
        )}
      </div>
    </div>
  )
}

export { ReceiptPreview }
export type { ReceiptPreviewProps }
