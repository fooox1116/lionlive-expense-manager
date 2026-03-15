"use client";

import * as React from "react";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { ReceiptUploader } from "@/components/expense/receipt-uploader";
import { ReceiptPreview } from "@/components/expense/receipt-preview";
import { ExpenseForm } from "@/components/expense/expense-form";
import {
  Loader2Icon,
  CheckCircle2Icon,
  XCircleIcon,
  ChevronDownIcon,
  ChevronUpIcon,
  UploadIcon,
  SendIcon,
  PlusIcon,
  ClipboardCopyIcon,
} from "lucide-react";
import type {
  Expense,
  DropdownOptions,
  AIExtractionResult,
  AIClassificationResult,
} from "@/types";

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------

type FlowState = "upload" | "processing" | "review" | "submitting" | "complete";

interface PendingExpense {
  id: string;
  file: File;
  fileBase64: string;
  previewUrl: string | null;
  expense: Partial<Expense>;
  aiOriginal: Partial<Expense>;
  aiConfidence: Record<string, number>;
  status: "pending" | "submitting" | "submitted" | "error";
  error?: string;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function fileToBase64(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => {
      const result = reader.result as string;
      // Strip the data URL prefix (e.g., "data:image/jpeg;base64,")
      const base64 = result.split(",")[1] ?? result;
      resolve(base64);
    };
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(file);
  });
}

function fileToPreviewUrl(file: File): string | null {
  if (file.type.startsWith("image/")) {
    return URL.createObjectURL(file);
  }
  return null;
}

function buildPartialExpense(
  extraction: AIExtractionResult,
  classification: AIClassificationResult
): Partial<Expense> {
  return {
    date: extraction.date,
    item: extraction.description_en,
    itemSpanish: extraction.description_es,
    pricePerUnit: extraction.amount,
    unit: extraction.unit,
    totalExpense: extraction.amount * extraction.unit,
    currency: extraction.currency,
    category: classification.category,
    subCategory: classification.subCategory,
    businessUnit: classification.businessUnit,
    oneTimeRecurrent: classification.oneTimeRecurrent,
    payer: classification.payer,
    expenseType: classification.expenseType,
    actualMonth: classification.actualMonth,
  };
}

function buildConfidenceMap(
  extraction: AIExtractionResult,
  classification: AIClassificationResult
): Record<string, number> {
  return {
    date: extraction.confidence.date,
    amount: extraction.confidence.amount,
    pricePerUnit: extraction.confidence.amount,
    currency: extraction.confidence.currency,
    unit: extraction.confidence.unit,
    item: extraction.confidence.description_en,
    itemSpanish: extraction.confidence.description_es,
    category: classification.confidence.category,
    subCategory: classification.confidence.subCategory,
    businessUnit: classification.confidence.businessUnit,
    oneTimeRecurrent: classification.confidence.oneTimeRecurrent,
    payer: classification.confidence.payer,
    expenseType: classification.confidence.expenseType,
    actualMonth: classification.confidence.actualMonth,
  };
}

// ---------------------------------------------------------------------------
// Component
// ---------------------------------------------------------------------------

export default function SubmitPage() {
  const [flowState, setFlowState] = React.useState<FlowState>("upload");
  const [pendingExpenses, setPendingExpenses] = React.useState<PendingExpense[]>([]);
  const [selectedIndex, setSelectedIndex] = React.useState<number>(0);
  const [expandedIndex, setExpandedIndex] = React.useState<number | null>(null);
  const [dropdownOptions, setDropdownOptions] = React.useState<DropdownOptions>({
    categories: [],
    businessUnits: [],
    subCategories: [],
    payers: [],
    expenseTypes: [],
    currencies: [],
  });
  const [optionsLoaded, setOptionsLoaded] = React.useState(false);
  const [processingProgress, setProcessingProgress] = React.useState({
    current: 0,
    total: 0,
  });

  const isBatch = pendingExpenses.length > 1;

  // -----------------------------------------------------------------------
  // Fetch dropdown options on mount
  // -----------------------------------------------------------------------
  React.useEffect(() => {
    async function fetchOptions() {
      try {
        const res = await fetch("/api/sheets/options");
        if (!res.ok) throw new Error("Failed to fetch options");
        const data: DropdownOptions = await res.json();
        setDropdownOptions(data);
        setOptionsLoaded(true);
      } catch (err) {
        console.error("Failed to load dropdown options:", err);
        toast.error("Failed to load form options. Some dropdowns may be empty.");
        setOptionsLoaded(true);
      }
    }
    fetchOptions();
  }, []);

  // -----------------------------------------------------------------------
  // Cleanup preview URLs on unmount
  // -----------------------------------------------------------------------
  React.useEffect(() => {
    return () => {
      pendingExpenses.forEach((pe) => {
        if (pe.previewUrl) URL.revokeObjectURL(pe.previewUrl);
      });
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // -----------------------------------------------------------------------
  // Handle file selection + AI processing
  // -----------------------------------------------------------------------
  async function handleFilesSelected(files: File[]) {
    if (files.length === 0) return;

    setFlowState("processing");
    setProcessingProgress({ current: 0, total: files.length });

    const results: PendingExpense[] = [];

    for (let i = 0; i < files.length; i++) {
      const file = files[i];
      setProcessingProgress({ current: i + 1, total: files.length });

      try {
        const base64 = await fileToBase64(file);
        const previewUrl = fileToPreviewUrl(file);

        // Call the AI scan endpoint
        const formData = new FormData();
        formData.append("file", file);

        const scanRes = await fetch("/api/receipts/scan", {
          method: "POST",
          body: formData,
        });

        if (!scanRes.ok) {
          const errData = await scanRes.json().catch(() => ({}));
          throw new Error(errData.error || `Scan failed with status ${scanRes.status}`);
        }

        const scanData: {
          extraction: AIExtractionResult;
          classification: AIClassificationResult;
        } = await scanRes.json();

        const partialExpense = buildPartialExpense(
          scanData.extraction,
          scanData.classification
        );
        const confidence = buildConfidenceMap(
          scanData.extraction,
          scanData.classification
        );

        results.push({
          id: crypto.randomUUID(),
          file,
          fileBase64: base64,
          previewUrl,
          expense: { ...partialExpense, id: crypto.randomUUID() },
          aiOriginal: { ...partialExpense },
          aiConfidence: confidence,
          status: "pending",
        });
      } catch (err) {
        console.error(`Failed to process file ${file.name}:`, err);
        toast.error(`Failed to process ${file.name}: ${err instanceof Error ? err.message : "Unknown error"}`);

        // Still add it with empty data so user can manually fill
        const base64 = await fileToBase64(file).catch(() => "");
        results.push({
          id: crypto.randomUUID(),
          file,
          fileBase64: base64,
          previewUrl: fileToPreviewUrl(file),
          expense: { id: crypto.randomUUID() },
          aiOriginal: {},
          aiConfidence: {},
          status: "pending",
          error: err instanceof Error ? err.message : "AI processing failed",
        });
      }
    }

    setPendingExpenses(results);
    setSelectedIndex(0);
    setExpandedIndex(null);
    setFlowState("review");

    if (results.length === 1) {
      toast.success("Receipt processed. Review the details and submit.");
    } else {
      const successCount = results.filter((r) => !r.error).length;
      toast.success(
        `Processed ${successCount} of ${results.length} receipts. Review and submit.`
      );
    }
  }

  // -----------------------------------------------------------------------
  // Handle single expense submit
  // -----------------------------------------------------------------------
  async function handleSubmitExpense(expense: Expense, index: number) {
    const pending = pendingExpenses[index];
    if (!pending) return;

    setPendingExpenses((prev) =>
      prev.map((p, i) => (i === index ? { ...p, status: "submitting" } : p))
    );
    setFlowState("submitting");

    try {
      const res = await fetch("/api/expenses/submit", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          expense,
          fileBase64: pending.fileBase64,
          fileName: pending.file.name,
          mimeType: pending.file.type,
          aiOriginal: pending.aiOriginal,
        }),
      });

      if (!res.ok) {
        const errData = await res.json().catch(() => ({}));
        throw new Error(errData.details || errData.error || "Submit failed");
      }

      const data = await res.json();

      setPendingExpenses((prev) =>
        prev.map((p, i) =>
          i === index ? { ...p, status: "submitted", expense } : p
        )
      );

      toast.success(
        `Expense submitted! Receipt: ${expense.item || "Unknown"}`
      );

      // Check if all are submitted in batch mode
      const updated = pendingExpenses.map((p, i) =>
        i === index ? { ...p, status: "submitted" as const } : p
      );
      const allDone = updated.every(
        (p) => p.status === "submitted" || p.status === "error"
      );

      if (!isBatch || allDone) {
        setFlowState("complete");
      } else {
        setFlowState("review");
        // Select next pending item
        const nextPending = updated.findIndex((p) => p.status === "pending");
        if (nextPending >= 0) setSelectedIndex(nextPending);
      }
    } catch (err) {
      console.error("Submit error:", err);
      const errorMsg = err instanceof Error ? err.message : "Unknown error";
      toast.error(`Failed to submit: ${errorMsg}`);

      setPendingExpenses((prev) =>
        prev.map((p, i) =>
          i === index ? { ...p, status: "error", error: errorMsg } : p
        )
      );
      setFlowState("review");
    }
  }

  // -----------------------------------------------------------------------
  // Handle batch submit all
  // -----------------------------------------------------------------------
  async function handleSubmitAll() {
    const pendingItems = pendingExpenses.filter((p) => p.status === "pending");
    if (pendingItems.length === 0) {
      toast.info("No pending expenses to submit.");
      return;
    }

    setFlowState("submitting");

    // Submit each one sequentially so we can update status individually
    for (let i = 0; i < pendingExpenses.length; i++) {
      const pe = pendingExpenses[i];
      if (pe.status !== "pending") continue;

      setPendingExpenses((prev) =>
        prev.map((p, idx) => (idx === i ? { ...p, status: "submitting" } : p))
      );

      try {
        const expense: Expense = {
          id: pe.expense.id ?? crypto.randomUUID(),
          actualMonth: pe.expense.actualMonth ?? 0,
          month: pe.expense.month ?? "",
          date: pe.expense.date ?? "",
          category: pe.expense.category ?? "",
          businessUnit: pe.expense.businessUnit ?? "",
          subCategory: pe.expense.subCategory ?? "",
          oneTimeRecurrent: pe.expense.oneTimeRecurrent ?? "One-time",
          receipts: "",
          itemSpanish: pe.expense.itemSpanish ?? "",
          item: pe.expense.item ?? "",
          pricePerUnit: pe.expense.pricePerUnit ?? 0,
          unit: pe.expense.unit ?? 1,
          totalExpense: pe.expense.totalExpense ?? 0,
          currency: pe.expense.currency ?? "USD",
          inUSD: pe.expense.inUSD ?? 0,
          payer: pe.expense.payer ?? "",
          reimbursementStatus: pe.expense.reimbursementStatus ?? "",
          reimbursementDate: pe.expense.reimbursementDate ?? "",
          expenseType: pe.expense.expenseType ?? "",
        };

        const res = await fetch("/api/expenses/submit", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            expense,
            fileBase64: pe.fileBase64,
            fileName: pe.file.name,
            mimeType: pe.file.type,
            aiOriginal: pe.aiOriginal,
          }),
        });

        if (!res.ok) {
          const errData = await res.json().catch(() => ({}));
          throw new Error(errData.details || errData.error || "Submit failed");
        }

        setPendingExpenses((prev) =>
          prev.map((p, idx) =>
            idx === i ? { ...p, status: "submitted", expense } : p
          )
        );
      } catch (err) {
        const errorMsg = err instanceof Error ? err.message : "Unknown error";
        setPendingExpenses((prev) =>
          prev.map((p, idx) =>
            idx === i ? { ...p, status: "error", error: errorMsg } : p
          )
        );
      }
    }

    // Show summary
    const final = pendingExpenses;
    const successCount = final.filter((p) => p.status === "submitted").length;
    const failCount = final.filter((p) => p.status === "error").length;

    if (failCount === 0) {
      toast.success(`All ${successCount} expenses submitted successfully!`);
    } else {
      toast.warning(
        `${successCount} submitted, ${failCount} failed. Check details below.`
      );
    }

    setFlowState("complete");
  }

  // -----------------------------------------------------------------------
  // Reset to start over
  // -----------------------------------------------------------------------
  function handleReset() {
    pendingExpenses.forEach((pe) => {
      if (pe.previewUrl) URL.revokeObjectURL(pe.previewUrl);
    });
    setPendingExpenses([]);
    setSelectedIndex(0);
    setExpandedIndex(null);
    setFlowState("upload");
  }

  // -----------------------------------------------------------------------
  // Render: Upload state
  // -----------------------------------------------------------------------
  if (flowState === "upload") {
    return (
      <div className="space-y-8">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Submit Expense</h1>
          <p className="text-muted-foreground">
            Upload one or more receipts to get started.
          </p>
        </div>
        <ReceiptUploader
          onFilesSelected={handleFilesSelected}
          processing={false}
        />
      </div>
    );
  }

  // -----------------------------------------------------------------------
  // Render: Processing state
  // -----------------------------------------------------------------------
  if (flowState === "processing") {
    return (
      <div className="space-y-8">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Submit Expense</h1>
          <p className="text-muted-foreground">Processing your receipts...</p>
        </div>
        <Card>
          <CardContent className="flex flex-col items-center justify-center gap-4 py-16">
            <Loader2Icon className="size-12 animate-spin text-primary" />
            <div className="text-center">
              <p className="text-lg font-medium">Analyzing receipts with AI</p>
              <p className="text-sm text-muted-foreground">
                Processing {processingProgress.current} of{" "}
                {processingProgress.total}...
              </p>
            </div>
            {processingProgress.total > 1 && (
              <div className="w-full max-w-xs">
                <div className="h-2 overflow-hidden rounded-full bg-muted">
                  <div
                    className="h-full rounded-full bg-primary transition-all duration-300"
                    style={{
                      width: `${(processingProgress.current / processingProgress.total) * 100}%`,
                    }}
                  />
                </div>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
    );
  }

  // -----------------------------------------------------------------------
  // Render: Complete state
  // -----------------------------------------------------------------------
  if (flowState === "complete") {
    const submitted = pendingExpenses.filter((p) => p.status === "submitted");
    const failed = pendingExpenses.filter((p) => p.status === "error");

    return (
      <div className="space-y-8">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Submit Expense</h1>
        </div>
        <Card>
          <CardContent className="flex flex-col items-center justify-center gap-6 py-16">
            <div className="flex size-16 items-center justify-center rounded-full bg-green-100 dark:bg-green-900/30">
              <CheckCircle2Icon className="size-8 text-green-600 dark:text-green-400" />
            </div>
            <div className="text-center">
              <p className="text-xl font-semibold">
                {failed.length === 0
                  ? "All expenses submitted!"
                  : "Submission complete"}
              </p>
              <p className="mt-1 text-sm text-muted-foreground">
                {submitted.length} expense{submitted.length !== 1 ? "s" : ""}{" "}
                submitted successfully
                {failed.length > 0 &&
                  `, ${failed.length} failed`}
              </p>
            </div>

            {/* Show failed items */}
            {failed.length > 0 && (
              <div className="w-full max-w-md space-y-2">
                <p className="text-sm font-medium text-destructive">
                  Failed items:
                </p>
                {failed.map((pe) => (
                  <div
                    key={pe.id}
                    className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm"
                  >
                    <p className="font-medium">
                      {pe.expense.item || pe.file.name}
                    </p>
                    <p className="text-xs text-muted-foreground">{pe.error}</p>
                  </div>
                ))}
              </div>
            )}

            <div className="flex gap-3">
              <Button onClick={handleReset} className="gap-2">
                <PlusIcon className="size-4" />
                Submit Another
              </Button>
              <Button
                variant="outline"
                onClick={() => (window.location.href = "/history")}
                className="gap-2"
              >
                <ClipboardCopyIcon className="size-4" />
                View History
              </Button>
            </div>
          </CardContent>
        </Card>
      </div>
    );
  }

  // -----------------------------------------------------------------------
  // Render: Review / Submitting state
  // -----------------------------------------------------------------------
  const selectedExpense = pendingExpenses[selectedIndex];
  const isSubmitting = flowState === "submitting";

  // Single-file review layout
  if (!isBatch && selectedExpense) {
    const receiptPreviewUrl =
      selectedExpense.previewUrl ||
      (selectedExpense.fileBase64
        ? `data:${selectedExpense.file.type};base64,${selectedExpense.fileBase64}`
        : undefined);

    return (
      <div className="space-y-6">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            Review Expense
          </h1>
          <p className="text-muted-foreground">
            Review the AI-extracted details and make any corrections before
            submitting.
          </p>
        </div>

        {selectedExpense.error && (
          <div className="rounded-lg border border-amber-400/50 bg-amber-50 p-4 text-sm dark:bg-amber-950/30">
            <p className="font-medium text-amber-800 dark:text-amber-300">
              AI processing had issues: {selectedExpense.error}
            </p>
            <p className="mt-1 text-amber-700 dark:text-amber-400">
              Please fill in the details manually.
            </p>
          </div>
        )}

        <ExpenseForm
          initialData={selectedExpense.expense}
          dropdownOptions={dropdownOptions}
          aiConfidence={selectedExpense.aiConfidence}
          receiptImageUrl={receiptPreviewUrl}
          onSubmit={(expense) => handleSubmitExpense(expense, selectedIndex)}
          onCancel={handleReset}
          loading={isSubmitting}
        />
      </div>
    );
  }

  // Batch review layout
  return (
    <div className="space-y-6">
      <div className="flex items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">
            Review Expenses ({pendingExpenses.length})
          </h1>
          <p className="text-muted-foreground">
            Review each expense and submit individually or all at once.
          </p>
        </div>
        <div className="flex gap-3">
          <Button variant="outline" onClick={handleReset} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button
            onClick={handleSubmitAll}
            disabled={
              isSubmitting ||
              pendingExpenses.every((p) => p.status !== "pending")
            }
            className="gap-2"
          >
            {isSubmitting ? (
              <Loader2Icon className="size-4 animate-spin" />
            ) : (
              <SendIcon className="size-4" />
            )}
            Submit All Pending
          </Button>
        </div>
      </div>

      <div className="space-y-3">
        {pendingExpenses.map((pe, index) => {
          const isExpanded = expandedIndex === index;

          return (
            <Card
              key={pe.id}
              className={cn(
                "transition-shadow",
                pe.status === "submitted" && "opacity-70",
                pe.status === "error" && "border-destructive/40"
              )}
            >
              {/* Summary row */}
              <div
                className="flex cursor-pointer items-center gap-4 p-4"
                onClick={() => {
                  if (isExpanded) {
                    setExpandedIndex(null);
                  } else {
                    setExpandedIndex(index);
                    setSelectedIndex(index);
                  }
                }}
              >
                {/* Thumbnail */}
                <div className="flex size-12 shrink-0 items-center justify-center overflow-hidden rounded border bg-muted/30">
                  {pe.previewUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={pe.previewUrl}
                      alt={pe.file.name}
                      className="size-full object-cover"
                    />
                  ) : (
                    <UploadIcon className="size-5 text-muted-foreground" />
                  )}
                </div>

                {/* Info */}
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium">
                    {pe.expense.item || pe.file.name}
                  </p>
                  <div className="flex items-center gap-2 text-xs text-muted-foreground">
                    {pe.expense.totalExpense ? (
                      <span>
                        {pe.expense.totalExpense.toLocaleString(undefined, {
                          minimumFractionDigits: 2,
                          maximumFractionDigits: 2,
                        })}{" "}
                        {pe.expense.currency || ""}
                      </span>
                    ) : null}
                    {pe.expense.category && (
                      <span className="truncate">{pe.expense.category}</span>
                    )}
                    {pe.expense.date && <span>{pe.expense.date}</span>}
                  </div>
                </div>

                {/* Status badge */}
                <div className="flex items-center gap-2">
                  <StatusBadge status={pe.status} />
                  {pe.status === "pending" && (
                    <Button
                      size="sm"
                      variant="outline"
                      onClick={(e) => {
                        e.stopPropagation();
                        // Build a full expense and submit
                        const expense: Expense = {
                          id: pe.expense.id ?? crypto.randomUUID(),
                          actualMonth: pe.expense.actualMonth ?? 0,
                          month: pe.expense.month ?? "",
                          date: pe.expense.date ?? "",
                          category: pe.expense.category ?? "",
                          businessUnit: pe.expense.businessUnit ?? "",
                          subCategory: pe.expense.subCategory ?? "",
                          oneTimeRecurrent:
                            pe.expense.oneTimeRecurrent ?? "One-time",
                          receipts: "",
                          itemSpanish: pe.expense.itemSpanish ?? "",
                          item: pe.expense.item ?? "",
                          pricePerUnit: pe.expense.pricePerUnit ?? 0,
                          unit: pe.expense.unit ?? 1,
                          totalExpense: pe.expense.totalExpense ?? 0,
                          currency: pe.expense.currency ?? "USD",
                          inUSD: pe.expense.inUSD ?? 0,
                          payer: pe.expense.payer ?? "",
                          reimbursementStatus:
                            pe.expense.reimbursementStatus ?? "",
                          reimbursementDate:
                            pe.expense.reimbursementDate ?? "",
                          expenseType: pe.expense.expenseType ?? "",
                        };
                        handleSubmitExpense(expense, index);
                      }}
                      disabled={isSubmitting}
                    >
                      Submit
                    </Button>
                  )}
                  {isExpanded ? (
                    <ChevronUpIcon className="size-4 text-muted-foreground" />
                  ) : (
                    <ChevronDownIcon className="size-4 text-muted-foreground" />
                  )}
                </div>
              </div>

              {/* Expanded edit form */}
              {isExpanded && pe.status === "pending" && (
                <CardContent className="border-t pt-4">
                  <ExpenseForm
                    initialData={pe.expense}
                    dropdownOptions={dropdownOptions}
                    aiConfidence={pe.aiConfidence}
                    receiptImageUrl={
                      pe.previewUrl ||
                      (pe.fileBase64
                        ? `data:${pe.file.type};base64,${pe.fileBase64}`
                        : undefined)
                    }
                    onSubmit={(expense) => handleSubmitExpense(expense, index)}
                    onCancel={() => setExpandedIndex(null)}
                    loading={isSubmitting}
                  />
                </CardContent>
              )}

              {/* Error details */}
              {isExpanded && pe.status === "error" && pe.error && (
                <CardContent className="border-t pt-4">
                  <p className="text-sm text-destructive">{pe.error}</p>
                </CardContent>
              )}
            </Card>
          );
        })}
      </div>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Status badge sub-component
// ---------------------------------------------------------------------------

function StatusBadge({ status }: { status: PendingExpense["status"] }) {
  switch (status) {
    case "pending":
      return (
        <Badge variant="outline" className="text-xs">
          Pending
        </Badge>
      );
    case "submitting":
      return (
        <Badge variant="outline" className="gap-1 text-xs text-primary">
          <Loader2Icon className="size-3 animate-spin" />
          Submitting
        </Badge>
      );
    case "submitted":
      return (
        <Badge
          variant="outline"
          className="gap-1 border-green-400/50 bg-green-50 text-xs text-green-700 dark:bg-green-950/30 dark:text-green-400"
        >
          <CheckCircle2Icon className="size-3" />
          Submitted
        </Badge>
      );
    case "error":
      return (
        <Badge
          variant="outline"
          className="gap-1 border-destructive/50 bg-destructive/5 text-xs text-destructive"
        >
          <XCircleIcon className="size-3" />
          Failed
        </Badge>
      );
  }
}
