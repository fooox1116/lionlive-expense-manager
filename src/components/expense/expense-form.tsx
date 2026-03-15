"use client"

import * as React from "react"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card"
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select"
import { Badge } from "@/components/ui/badge"
import { Combobox } from "@/components/ui/combobox"
import { ReceiptPreview } from "@/components/expense/receipt-preview"
import { Loader2Icon, AlertTriangleIcon } from "lucide-react"
import type { Expense, DropdownOptions } from "@/types"

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

const MONTH_NAMES = [
  "January", "February", "March", "April", "May", "June",
  "July", "August", "September", "October", "November", "December",
]

function deriveMonth(dateStr: string): string {
  if (!dateStr) return ""
  const d = new Date(dateStr + "T00:00:00")
  if (isNaN(d.getTime())) return ""
  return `${MONTH_NAMES[d.getMonth()]} ${d.getFullYear()}`
}

function deriveActualMonth(dateStr: string): number {
  if (!dateStr) return 0
  const d = new Date(dateStr + "T00:00:00")
  if (isNaN(d.getTime())) return 0
  return d.getMonth() + 1
}

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

interface ExpenseFormProps {
  initialData: Partial<Expense>
  dropdownOptions: DropdownOptions
  aiConfidence?: Record<string, number>
  onSubmit: (expense: Expense) => void
  onCancel: () => void
  receiptImageUrl?: string
  loading?: boolean
}

type FormData = {
  date: string
  category: string
  businessUnit: string
  subCategory: string
  oneTimeRecurrent: string
  item: string
  itemSpanish: string
  pricePerUnit: string
  unit: string
  currency: string
  payer: string
  expenseType: string
  actualMonth: string
}

// ---------------------------------------------------------------------------
// Low-confidence indicator
// ---------------------------------------------------------------------------

function LowConfidenceBadge() {
  return (
    <Badge variant="outline" className="ml-1.5 border-amber-400/50 bg-amber-50 text-amber-700 text-[10px] px-1.5 py-0 dark:bg-amber-950/30 dark:text-amber-400 dark:border-amber-500/30">
      <AlertTriangleIcon className="mr-0.5 size-2.5" />
      Low confidence
    </Badge>
  )
}

function fieldHasLowConfidence(
  fieldName: string,
  aiConfidence?: Record<string, number>
): boolean {
  if (!aiConfidence) return false
  const confidence = aiConfidence[fieldName]
  return confidence !== undefined && confidence < 0.7
}

function fieldBorderClass(
  fieldName: string,
  aiConfidence?: Record<string, number>
): string {
  return fieldHasLowConfidence(fieldName, aiConfidence)
    ? "border-amber-400 dark:border-amber-500/50"
    : ""
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

function ExpenseForm({
  initialData,
  dropdownOptions,
  aiConfidence,
  onSubmit,
  onCancel,
  receiptImageUrl,
  loading = false,
}: ExpenseFormProps) {
  // ------- form state -------
  const [form, setForm] = React.useState<FormData>(() => ({
    date: initialData.date ?? "",
    category: initialData.category ?? "",
    businessUnit: initialData.businessUnit ?? "",
    subCategory: initialData.subCategory ?? "",
    oneTimeRecurrent: initialData.oneTimeRecurrent ?? "One-time",
    item: initialData.item ?? "",
    itemSpanish: initialData.itemSpanish ?? "",
    pricePerUnit: initialData.pricePerUnit?.toString() ?? "",
    unit: initialData.unit?.toString() ?? "1",
    currency: initialData.currency ?? "USD",
    payer: initialData.payer ?? "",
    expenseType: initialData.expenseType ?? "",
    actualMonth: initialData.actualMonth?.toString() ?? "",
  }))

  const [inUSD, setInUSD] = React.useState<number | null>(
    initialData.inUSD ?? null
  )
  const [fetchingRate, setFetchingRate] = React.useState(false)

  // ------- derived values -------
  const priceNum = parseFloat(form.pricePerUnit) || 0
  const unitNum = parseFloat(form.unit) || 0
  const totalExpense = priceNum * unitNum
  const monthDisplay = deriveMonth(form.date)

  // Auto-derive actualMonth from date if not manually overridden
  const [actualMonthManual, setActualMonthManual] = React.useState(false)
  React.useEffect(() => {
    if (!actualMonthManual && form.date) {
      const derived = deriveActualMonth(form.date)
      if (derived > 0) {
        setForm((prev) => ({ ...prev, actualMonth: derived.toString() }))
      }
    }
  }, [form.date, actualMonthManual])

  // ------- exchange rate fetch -------
  React.useEffect(() => {
    if (form.currency === "USD") {
      setInUSD(totalExpense)
      return
    }
    if (!form.currency || totalExpense === 0) {
      setInUSD(null)
      return
    }

    const controller = new AbortController()
    setFetchingRate(true)

    async function fetchRate() {
      try {
        const res = await fetch(
          `/api/exchange-rate?from=${encodeURIComponent(form.currency)}&to=USD&amount=${totalExpense}`,
          { signal: controller.signal }
        )
        if (!res.ok) throw new Error("Failed to fetch exchange rate")
        const data = await res.json()
        setInUSD(data.converted ?? null)
      } catch (err) {
        if ((err as Error).name !== "AbortError") {
          // Silently fall back - the user can manually adjust if needed
          setInUSD(null)
        }
      } finally {
        setFetchingRate(false)
      }
    }

    const timeout = setTimeout(fetchRate, 400) // debounce
    return () => {
      clearTimeout(timeout)
      controller.abort()
    }
  }, [form.currency, totalExpense])

  // ------- update helpers -------
  function updateField(field: keyof FormData, value: string) {
    setForm((prev) => ({ ...prev, [field]: value }))
  }

  // ------- submit -------
  function handleSubmit(e: React.FormEvent) {
    e.preventDefault()

    const expense: Expense = {
      id: initialData.id ?? crypto.randomUUID(),
      date: form.date,
      category: form.category,
      businessUnit: form.businessUnit,
      subCategory: form.subCategory,
      oneTimeRecurrent: form.oneTimeRecurrent,
      item: form.item,
      itemSpanish: form.itemSpanish,
      pricePerUnit: priceNum,
      unit: unitNum,
      totalExpense,
      currency: form.currency,
      inUSD: inUSD ?? 0,
      payer: form.payer,
      expenseType: form.expenseType,
      actualMonth: parseInt(form.actualMonth) || deriveActualMonth(form.date),
      month: monthDisplay,
      receipts: initialData.receipts ?? "",
      reimbursementStatus: initialData.reimbursementStatus ?? "",
      reimbursementDate: initialData.reimbursementDate ?? "",
    }

    onSubmit(expense)
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-6">
      <div className="flex flex-col gap-6 lg:flex-row">
        {/* Receipt preview (side panel on desktop) */}
        {receiptImageUrl && (
          <div className="w-full shrink-0 lg:w-80">
            <Card>
              <CardHeader>
                <CardTitle>Receipt</CardTitle>
              </CardHeader>
              <CardContent>
                <ReceiptPreview
                  imageUrl={receiptImageUrl}
                  mimeType={
                    receiptImageUrl.startsWith("data:application/pdf") ||
                    receiptImageUrl.endsWith(".pdf")
                      ? "application/pdf"
                      : "image/jpeg"
                  }
                />
              </CardContent>
            </Card>
          </div>
        )}

        {/* Form fields */}
        <Card className="flex-1">
          <CardHeader>
            <CardTitle>Expense Details</CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-1 gap-x-6 gap-y-4 md:grid-cols-2">
              {/* Date */}
              <div className="space-y-1.5">
                <Label htmlFor="date">
                  Date <span className="text-destructive">*</span>
                  {fieldHasLowConfidence("date", aiConfidence) && <LowConfidenceBadge />}
                </Label>
                <Input
                  id="date"
                  type="date"
                  required
                  value={form.date}
                  onChange={(e) => updateField("date", e.target.value)}
                  className={fieldBorderClass("date", aiConfidence)}
                />
              </div>

              {/* Category */}
              <div className="space-y-1.5">
                <Label>
                  Category
                  {fieldHasLowConfidence("category", aiConfidence) && <LowConfidenceBadge />}
                </Label>
                <Combobox
                  options={dropdownOptions.categories}
                  value={form.category}
                  onChange={(v) => updateField("category", v)}
                  placeholder="Select category..."
                  className={fieldBorderClass("category", aiConfidence)}
                />
              </div>

              {/* Business Unit */}
              <div className="space-y-1.5">
                <Label>
                  Business Unit
                  {fieldHasLowConfidence("businessUnit", aiConfidence) && <LowConfidenceBadge />}
                </Label>
                <Combobox
                  options={dropdownOptions.businessUnits}
                  value={form.businessUnit}
                  onChange={(v) => updateField("businessUnit", v)}
                  placeholder="Select business unit..."
                  className={fieldBorderClass("businessUnit", aiConfidence)}
                />
              </div>

              {/* Sub Category */}
              <div className="space-y-1.5">
                <Label>
                  Sub Category
                  {fieldHasLowConfidence("subCategory", aiConfidence) && <LowConfidenceBadge />}
                </Label>
                <Combobox
                  options={dropdownOptions.subCategories}
                  value={form.subCategory}
                  onChange={(v) => updateField("subCategory", v)}
                  placeholder="Select sub category..."
                  className={fieldBorderClass("subCategory", aiConfidence)}
                />
              </div>

              {/* One-time / Recurrent */}
              <div className="space-y-1.5">
                <Label>
                  One-time / Recurrent
                  {fieldHasLowConfidence("oneTimeRecurrent", aiConfidence) && <LowConfidenceBadge />}
                </Label>
                <Select
                  value={form.oneTimeRecurrent}
                  onValueChange={(v) => updateField("oneTimeRecurrent", v ?? "")}
                >
                  <SelectTrigger className={cn("w-full", fieldBorderClass("oneTimeRecurrent", aiConfidence))}>
                    <SelectValue placeholder="Select..." />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="One-time">One-time</SelectItem>
                    <SelectItem value="Recurrent">Recurrent</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {/* Item - English */}
              <div className="space-y-1.5">
                <Label htmlFor="item">
                  Item - English <span className="text-destructive">*</span>
                  {fieldHasLowConfidence("item", aiConfidence) && <LowConfidenceBadge />}
                </Label>
                <Input
                  id="item"
                  type="text"
                  required
                  value={form.item}
                  onChange={(e) => updateField("item", e.target.value)}
                  placeholder="Item description in English"
                  className={fieldBorderClass("item", aiConfidence)}
                />
              </div>

              {/* Item - Spanish */}
              <div className="space-y-1.5">
                <Label htmlFor="itemSpanish">
                  Item - Spanish
                  {fieldHasLowConfidence("itemSpanish", aiConfidence) && <LowConfidenceBadge />}
                </Label>
                <Input
                  id="itemSpanish"
                  type="text"
                  value={form.itemSpanish}
                  onChange={(e) => updateField("itemSpanish", e.target.value)}
                  placeholder="Descripcion del articulo"
                  className={fieldBorderClass("itemSpanish", aiConfidence)}
                />
              </div>

              {/* Price/Unit */}
              <div className="space-y-1.5">
                <Label htmlFor="pricePerUnit">
                  Price/Unit <span className="text-destructive">*</span>
                  {fieldHasLowConfidence("pricePerUnit", aiConfidence) && <LowConfidenceBadge />}
                </Label>
                <Input
                  id="pricePerUnit"
                  type="number"
                  required
                  min={0}
                  step="0.01"
                  value={form.pricePerUnit}
                  onChange={(e) => updateField("pricePerUnit", e.target.value)}
                  placeholder="0.00"
                  className={fieldBorderClass("pricePerUnit", aiConfidence)}
                />
              </div>

              {/* Unit */}
              <div className="space-y-1.5">
                <Label htmlFor="unit">
                  Unit <span className="text-destructive">*</span>
                  {fieldHasLowConfidence("unit", aiConfidence) && <LowConfidenceBadge />}
                </Label>
                <Input
                  id="unit"
                  type="number"
                  required
                  min={1}
                  step="1"
                  value={form.unit}
                  onChange={(e) => updateField("unit", e.target.value)}
                  placeholder="1"
                  className={fieldBorderClass("unit", aiConfidence)}
                />
              </div>

              {/* Currency */}
              <div className="space-y-1.5">
                <Label>
                  Currency
                  {fieldHasLowConfidence("currency", aiConfidence) && <LowConfidenceBadge />}
                </Label>
                <Combobox
                  options={dropdownOptions.currencies}
                  value={form.currency}
                  onChange={(v) => updateField("currency", v)}
                  placeholder="Select currency..."
                  className={fieldBorderClass("currency", aiConfidence)}
                />
              </div>

              {/* Payer */}
              <div className="space-y-1.5">
                <Label>
                  Payer
                  {fieldHasLowConfidence("payer", aiConfidence) && <LowConfidenceBadge />}
                </Label>
                <Combobox
                  options={dropdownOptions.payers}
                  value={form.payer}
                  onChange={(v) => updateField("payer", v)}
                  placeholder="Select payer..."
                  className={fieldBorderClass("payer", aiConfidence)}
                />
              </div>

              {/* Expense Type */}
              <div className="space-y-1.5">
                <Label>
                  Expense Type
                  {fieldHasLowConfidence("expenseType", aiConfidence) && <LowConfidenceBadge />}
                </Label>
                <Combobox
                  options={dropdownOptions.expenseTypes}
                  value={form.expenseType}
                  onChange={(v) => updateField("expenseType", v)}
                  placeholder="Select expense type..."
                  className={fieldBorderClass("expenseType", aiConfidence)}
                />
              </div>

              {/* Actual Month */}
              <div className="space-y-1.5">
                <Label htmlFor="actualMonth">
                  Actual Month (1-12)
                  {fieldHasLowConfidence("actualMonth", aiConfidence) && <LowConfidenceBadge />}
                </Label>
                <Input
                  id="actualMonth"
                  type="number"
                  min={1}
                  max={12}
                  value={form.actualMonth}
                  onChange={(e) => {
                    setActualMonthManual(true)
                    updateField("actualMonth", e.target.value)
                  }}
                  placeholder="Auto-derived from date"
                  className={fieldBorderClass("actualMonth", aiConfidence)}
                />
              </div>

              {/* Month (read-only derived) */}
              <div className="space-y-1.5">
                <Label>Month</Label>
                <div className="flex h-8 items-center rounded-lg border border-input bg-muted/50 px-2.5 text-sm text-muted-foreground">
                  {monthDisplay || "Derived from date"}
                </div>
              </div>

              {/* ---- Calculated Fields ---- */}

              {/* Total Expense */}
              <div className="space-y-1.5">
                <Label>Total Expense</Label>
                <div className="flex h-8 items-center rounded-lg border border-input bg-muted/50 px-2.5 text-sm font-medium">
                  {totalExpense > 0
                    ? totalExpense.toLocaleString(undefined, {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })
                    : "--"}
                  {form.currency && totalExpense > 0 && (
                    <span className="ml-1 text-muted-foreground">{form.currency}</span>
                  )}
                </div>
              </div>

              {/* In USD */}
              <div className="space-y-1.5">
                <Label>
                  In USD
                  {fetchingRate && (
                    <Loader2Icon className="ml-1 inline size-3 animate-spin text-muted-foreground" />
                  )}
                </Label>
                <div className="flex h-8 items-center rounded-lg border border-input bg-muted/50 px-2.5 text-sm font-medium">
                  {inUSD !== null
                    ? `$${inUSD.toLocaleString(undefined, {
                        minimumFractionDigits: 2,
                        maximumFractionDigits: 2,
                      })}`
                    : "--"}
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      </div>

      {/* Actions */}
      <div className="flex items-center justify-end gap-3">
        <Button
          type="button"
          variant="outline"
          onClick={onCancel}
          disabled={loading}
        >
          Cancel
        </Button>
        <Button type="submit" disabled={loading}>
          {loading && <Loader2Icon className="mr-1.5 size-4 animate-spin" />}
          Submit Expense
        </Button>
      </div>
    </form>
  )
}

export { ExpenseForm }
export type { ExpenseFormProps }
