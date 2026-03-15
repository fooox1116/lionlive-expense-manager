"use client"

import * as React from "react"
import { cn } from "@/lib/utils"
import { Input } from "@/components/ui/input"
import { ChevronDownIcon, PlusIcon, CheckIcon, SearchIcon } from "lucide-react"

interface ComboboxProps {
  options: string[]
  value: string
  onChange: (value: string) => void
  placeholder?: string
  allowCustom?: boolean
  className?: string
}

function Combobox({
  options,
  value,
  onChange,
  placeholder = "Select...",
  allowCustom = true,
  className,
}: ComboboxProps) {
  const [open, setOpen] = React.useState(false)
  const [search, setSearch] = React.useState("")
  const [addingNew, setAddingNew] = React.useState(false)
  const [customValue, setCustomValue] = React.useState("")
  const containerRef = React.useRef<HTMLDivElement>(null)
  const inputRef = React.useRef<HTMLInputElement>(null)
  const customInputRef = React.useRef<HTMLInputElement>(null)

  const filteredOptions = React.useMemo(() => {
    if (!search) return options
    const lower = search.toLowerCase()
    return options.filter((opt) => opt.toLowerCase().includes(lower))
  }, [options, search])

  React.useEffect(() => {
    function handleClickOutside(e: MouseEvent) {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false)
        setSearch("")
        setAddingNew(false)
      }
    }
    document.addEventListener("mousedown", handleClickOutside)
    return () => document.removeEventListener("mousedown", handleClickOutside)
  }, [])

  React.useEffect(() => {
    if (addingNew && customInputRef.current) {
      customInputRef.current.focus()
    }
  }, [addingNew])

  function handleSelect(option: string) {
    onChange(option)
    setOpen(false)
    setSearch("")
    setAddingNew(false)
  }

  function handleAddNew() {
    if (customValue.trim()) {
      onChange(customValue.trim())
      setCustomValue("")
      setAddingNew(false)
      setOpen(false)
      setSearch("")
    }
  }

  function handleKeyDown(e: React.KeyboardEvent) {
    if (e.key === "Escape") {
      setOpen(false)
      setSearch("")
      setAddingNew(false)
    }
  }

  return (
    <div ref={containerRef} className={cn("relative", className)} onKeyDown={handleKeyDown}>
      {/* Trigger */}
      <button
        type="button"
        onClick={() => {
          setOpen(!open)
          if (!open) {
            setTimeout(() => inputRef.current?.focus(), 0)
          }
        }}
        className={cn(
          "flex h-8 w-full items-center justify-between gap-1.5 rounded-lg border border-input bg-transparent px-2.5 py-1 text-sm transition-colors outline-none",
          "focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/50",
          "dark:bg-input/30 dark:hover:bg-input/50",
          !value && "text-muted-foreground"
        )}
      >
        <span className="truncate text-left">{value || placeholder}</span>
        <ChevronDownIcon className="size-4 shrink-0 text-muted-foreground" />
      </button>

      {/* Dropdown */}
      {open && (
        <div className="absolute z-50 mt-1 w-full min-w-36 overflow-hidden rounded-lg border bg-popover text-popover-foreground shadow-md animate-in fade-in-0 zoom-in-95">
          {/* Search input */}
          <div className="border-b p-1.5">
            <div className="relative">
              <SearchIcon className="absolute left-2 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
              <input
                ref={inputRef}
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search..."
                className="h-7 w-full rounded-md bg-transparent pl-7 pr-2 text-sm outline-none placeholder:text-muted-foreground"
              />
            </div>
          </div>

          {/* Options list */}
          <div className="max-h-48 overflow-y-auto p-1">
            {filteredOptions.length === 0 && !allowCustom && (
              <div className="px-2 py-1.5 text-sm text-muted-foreground">No results found</div>
            )}
            {filteredOptions.map((option) => (
              <button
                key={option}
                type="button"
                onClick={() => handleSelect(option)}
                className={cn(
                  "relative flex w-full cursor-default items-center gap-1.5 rounded-md px-2 py-1.5 text-sm outline-none select-none hover:bg-accent hover:text-accent-foreground",
                  value === option && "bg-accent/50"
                )}
              >
                <span className="flex-1 text-left truncate">{option}</span>
                {value === option && (
                  <CheckIcon className="size-3.5 shrink-0" />
                )}
              </button>
            ))}

            {/* Add new option */}
            {allowCustom && (
              <>
                {filteredOptions.length > 0 && (
                  <div className="my-1 h-px bg-border" />
                )}
                {addingNew ? (
                  <div className="flex items-center gap-1 p-1">
                    <Input
                      ref={customInputRef}
                      value={customValue}
                      onChange={(e) => setCustomValue(e.target.value)}
                      placeholder="Enter new value..."
                      className="h-7 text-sm"
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault()
                          handleAddNew()
                        }
                      }}
                    />
                    <button
                      type="button"
                      onClick={handleAddNew}
                      className="flex h-7 shrink-0 items-center justify-center rounded-md bg-primary px-2 text-xs text-primary-foreground hover:bg-primary/80"
                    >
                      Add
                    </button>
                  </div>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setAddingNew(true)
                      setCustomValue(search)
                    }}
                    className="flex w-full items-center gap-1.5 rounded-md px-2 py-1.5 text-sm text-muted-foreground outline-none hover:bg-accent hover:text-accent-foreground"
                  >
                    <PlusIcon className="size-3.5" />
                    <span>Add new...</span>
                  </button>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </div>
  )
}

export { Combobox }
export type { ComboboxProps }
