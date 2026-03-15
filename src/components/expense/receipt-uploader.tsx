"use client"

import * as React from "react"
import { cn } from "@/lib/utils"
import { Card, CardContent } from "@/components/ui/card"
import { Button } from "@/components/ui/button"
import {
  CameraIcon,
  UploadIcon,
  FileTextIcon,
  XIcon,
  Loader2Icon,
  ImageIcon,
} from "lucide-react"

const ACCEPTED_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
  "application/pdf",
]
const MAX_FILE_SIZE = 10 * 1024 * 1024 // 10MB
const ACCEPT_STRING = ACCEPTED_TYPES.join(",")

interface FileWithPreview {
  file: File
  id: string
  previewUrl: string | null
  status: "pending" | "ready" | "error"
  error?: string
}

interface ReceiptUploaderProps {
  onFilesSelected: (files: File[]) => void
  processing: boolean
  maxFiles?: number
}

function ReceiptUploader({
  onFilesSelected,
  processing,
  maxFiles = 20,
}: ReceiptUploaderProps) {
  const [files, setFiles] = React.useState<FileWithPreview[]>([])
  const [dragActive, setDragActive] = React.useState(false)
  const fileInputRef = React.useRef<HTMLInputElement>(null)
  const cameraInputRef = React.useRef<HTMLInputElement>(null)

  const isMobile = React.useMemo(() => {
    if (typeof window === "undefined") return false
    return /iPhone|iPad|iPod|Android/i.test(navigator.userAgent)
  }, [])

  function validateFile(file: File): string | null {
    if (!ACCEPTED_TYPES.includes(file.type)) {
      return `Unsupported file type: ${file.type || "unknown"}`
    }
    if (file.size > MAX_FILE_SIZE) {
      return `File too large: ${(file.size / 1024 / 1024).toFixed(1)}MB (max 10MB)`
    }
    return null
  }

  function createPreview(file: File): string | null {
    if (file.type.startsWith("image/")) {
      return URL.createObjectURL(file)
    }
    return null
  }

  const processFiles = React.useCallback(
    (incoming: FileList | File[]) => {
      const fileArray = Array.from(incoming)
      const remaining = maxFiles - files.length
      if (remaining <= 0) return

      const toProcess = fileArray.slice(0, remaining)
      const newFiles: FileWithPreview[] = toProcess.map((file) => {
        const error = validateFile(file)
        return {
          file,
          id: `${file.name}-${Date.now()}-${Math.random().toString(36).slice(2)}`,
          previewUrl: error ? null : createPreview(file),
          status: error ? "error" : "ready",
          error: error ?? undefined,
        }
      })

      const updated = [...files, ...newFiles]
      setFiles(updated)

      const validFiles = updated
        .filter((f) => f.status === "ready")
        .map((f) => f.file)
      if (validFiles.length > 0) {
        onFilesSelected(validFiles)
      }
    },
    [files, maxFiles, onFilesSelected]
  )

  function handleDrag(e: React.DragEvent) {
    e.preventDefault()
    e.stopPropagation()
    if (e.type === "dragenter" || e.type === "dragover") {
      setDragActive(true)
    } else if (e.type === "dragleave") {
      setDragActive(false)
    }
  }

  function handleDrop(e: React.DragEvent) {
    e.preventDefault()
    e.stopPropagation()
    setDragActive(false)
    if (e.dataTransfer.files?.length) {
      processFiles(e.dataTransfer.files)
    }
  }

  function handleFileInput(e: React.ChangeEvent<HTMLInputElement>) {
    if (e.target.files?.length) {
      processFiles(e.target.files)
    }
    // Reset input so the same file can be selected again
    e.target.value = ""
  }

  function removeFile(id: string) {
    setFiles((prev) => {
      const file = prev.find((f) => f.id === id)
      if (file?.previewUrl) {
        URL.revokeObjectURL(file.previewUrl)
      }
      const updated = prev.filter((f) => f.id !== id)
      const validFiles = updated
        .filter((f) => f.status === "ready")
        .map((f) => f.file)
      onFilesSelected(validFiles)
      return updated
    })
  }

  // Cleanup object URLs on unmount
  React.useEffect(() => {
    return () => {
      files.forEach((f) => {
        if (f.previewUrl) URL.revokeObjectURL(f.previewUrl)
      })
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <Card>
      <CardContent className="space-y-4">
        {/* Drop zone */}
        <div
          onDragEnter={handleDrag}
          onDragLeave={handleDrag}
          onDragOver={handleDrag}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          className={cn(
            "relative flex min-h-[160px] cursor-pointer flex-col items-center justify-center gap-3 rounded-lg border-2 border-dashed p-6 transition-colors",
            dragActive
              ? "border-primary bg-primary/5"
              : "border-muted-foreground/25 hover:border-muted-foreground/50 hover:bg-muted/50",
            processing && "pointer-events-none opacity-60"
          )}
        >
          {processing ? (
            <>
              <Loader2Icon className="size-10 animate-spin text-primary" />
              <p className="text-sm font-medium text-muted-foreground">
                Processing receipts...
              </p>
            </>
          ) : (
            <>
              <div className="flex items-center justify-center rounded-full bg-muted p-3">
                <CameraIcon className="size-6 text-muted-foreground" />
              </div>
              <div className="text-center">
                <p className="text-sm font-medium">
                  Drag receipts here or click to browse
                </p>
                <p className="mt-1 text-xs text-muted-foreground">
                  Supports JPG, PNG, WebP, PDF up to 10MB
                </p>
                {files.length > 0 && (
                  <p className="mt-1 text-xs text-muted-foreground">
                    {files.filter((f) => f.status === "ready").length} of{" "}
                    {maxFiles} files selected
                  </p>
                )}
              </div>
            </>
          )}

          {/* Hidden file inputs */}
          <input
            ref={fileInputRef}
            type="file"
            accept={ACCEPT_STRING}
            multiple
            onChange={handleFileInput}
            className="hidden"
          />
        </div>

        {/* Camera capture button (mobile) */}
        {isMobile && (
          <div className="flex justify-center">
            <Button
              type="button"
              variant="outline"
              onClick={() => cameraInputRef.current?.click()}
              disabled={processing || files.length >= maxFiles}
              className="gap-2"
            >
              <CameraIcon className="size-4" />
              Take Photo
            </Button>
            <input
              ref={cameraInputRef}
              type="file"
              accept="image/*"
              capture="environment"
              onChange={handleFileInput}
              className="hidden"
            />
          </div>
        )}

        {/* File previews */}
        {files.length > 0 && (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 md:grid-cols-4">
            {files.map((fileItem) => (
              <div
                key={fileItem.id}
                className={cn(
                  "group relative flex flex-col items-center gap-1.5 rounded-lg border p-2",
                  fileItem.status === "error"
                    ? "border-destructive/50 bg-destructive/5"
                    : "border-border bg-muted/30"
                )}
              >
                {/* Remove button */}
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation()
                    removeFile(fileItem.id)
                  }}
                  className="absolute -right-1.5 -top-1.5 z-10 flex size-5 items-center justify-center rounded-full bg-foreground text-background opacity-0 transition-opacity hover:bg-foreground/80 group-hover:opacity-100"
                >
                  <XIcon className="size-3" />
                </button>

                {/* Thumbnail */}
                <div className="flex h-16 w-full items-center justify-center overflow-hidden rounded">
                  {fileItem.previewUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={fileItem.previewUrl}
                      alt={fileItem.file.name}
                      className="h-full w-full object-cover rounded"
                    />
                  ) : fileItem.file.type === "application/pdf" ? (
                    <FileTextIcon className="size-8 text-muted-foreground" />
                  ) : (
                    <ImageIcon className="size-8 text-muted-foreground" />
                  )}
                </div>

                {/* File info */}
                <div className="w-full text-center">
                  <p className="truncate text-xs font-medium">
                    {fileItem.file.name}
                  </p>
                  <p className="text-[10px] text-muted-foreground">
                    {(fileItem.file.size / 1024).toFixed(0)} KB
                  </p>
                </div>

                {/* Error message */}
                {fileItem.status === "error" && fileItem.error && (
                  <p className="text-[10px] text-destructive leading-tight">
                    {fileItem.error}
                  </p>
                )}

                {/* Processing overlay */}
                {processing && fileItem.status === "ready" && (
                  <div className="absolute inset-0 flex items-center justify-center rounded-lg bg-background/60">
                    <Loader2Icon className="size-5 animate-spin text-primary" />
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  )
}

export { ReceiptUploader }
export type { ReceiptUploaderProps }
