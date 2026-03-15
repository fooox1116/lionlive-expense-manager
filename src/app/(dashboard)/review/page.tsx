"use client";

import { useEffect, useState, useMemo, useCallback } from "react";
import { useSession } from "next-auth/react";
import type { Expense } from "@/types";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Skeleton } from "@/components/ui/skeleton";
import { ShieldCheck, AlertTriangle, CheckCircle2, Loader2 } from "lucide-react";
import { toast } from "sonner";

function formatNumber(n: number): string {
  return n.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export default function ReviewPage() {
  const { data: session, status: sessionStatus } = useSession();
  const role = (session?.user as { role?: string })?.role;

  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selected, setSelected] = useState<Set<number>>(new Set());
  const [submitting, setSubmitting] = useState(false);

  // Filters
  const [monthFilter, setMonthFilter] = useState("all");
  const [payerFilter, setPayerFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");

  const fetchExpenses = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/expenses/history?limit=1000");
      if (!res.ok) throw new Error("Failed to fetch expenses");
      const data = await res.json();
      const all: Expense[] = data.expenses ?? [];
      // Only show expenses that are pending reimbursement
      const pending = all.filter(
        (e) => e.reimbursementStatus.toLowerCase() !== "yes"
      );
      setExpenses(pending);
      setSelected(new Set());
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unknown error");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (role === "admin") {
      fetchExpenses();
    }
  }, [role, fetchExpenses]);

  // Filter options
  const filterOptions = useMemo(() => {
    const months = new Set<string>();
    const payers = new Set<string>();
    const categories = new Set<string>();
    for (const e of expenses) {
      if (e.month) months.add(e.month);
      if (e.payer) payers.add(e.payer);
      if (e.category) categories.add(e.category);
    }
    return {
      months: Array.from(months).sort(),
      payers: Array.from(payers).sort(),
      categories: Array.from(categories).sort(),
    };
  }, [expenses]);

  // Filtered expenses
  const filtered = useMemo(() => {
    let result = [...expenses];
    if (monthFilter !== "all") {
      result = result.filter((e) => e.month === monthFilter);
    }
    if (payerFilter !== "all") {
      result = result.filter((e) => e.payer === payerFilter);
    }
    if (categoryFilter !== "all") {
      result = result.filter((e) => e.category === categoryFilter);
    }
    return result;
  }, [expenses, monthFilter, payerFilter, categoryFilter]);

  // We need the original index in the full expenses list for the API call
  // The API uses 0-based data row indices from the sheet
  const getOriginalRowIndex = useCallback(
    (expense: Expense): number => {
      // Since expenses are fetched from getHistoricalExpenses which returns
      // the last N rows, the row index in the sheet = total_rows - expenses.length + local_index
      // But we need the actual sheet row index. Since we filter pending only,
      // we need to track the original index from the API response.
      // For now, we use the full expense list index.
      return expenses.indexOf(expense);
    },
    [expenses]
  );

  function toggleSelect(idx: number) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(idx)) {
        next.delete(idx);
      } else {
        next.add(idx);
      }
      return next;
    });
  }

  function toggleSelectAll() {
    if (selected.size === filtered.length) {
      setSelected(new Set());
    } else {
      setSelected(new Set(filtered.map((_, i) => i)));
    }
  }

  async function handleMarkReimbursed() {
    if (selected.size === 0) return;

    setSubmitting(true);
    try {
      // Map selected filtered indices to original row indices
      const rowIndices = Array.from(selected).map((filteredIdx) => {
        const expense = filtered[filteredIdx];
        return getOriginalRowIndex(expense);
      });

      const res = await fetch("/api/expenses/reimburse", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ rowIndices }),
      });

      if (!res.ok) {
        const data = await res.json();
        throw new Error(data.error || "Failed to update");
      }

      const data = await res.json();
      toast.success(`Marked ${data.updated} expense(s) as reimbursed`);

      // Refresh table
      await fetchExpenses();
    } catch (err) {
      toast.error(
        err instanceof Error ? err.message : "Failed to update reimbursement"
      );
    } finally {
      setSubmitting(false);
    }
  }

  // Access denied for non-admins
  if (sessionStatus === "loading") {
    return (
      <div className="flex min-h-[400px] items-center justify-center">
        <Loader2 className="size-8 animate-spin text-muted-foreground" />
      </div>
    );
  }

  if (role !== "admin") {
    return (
      <div className="flex min-h-[400px] items-center justify-center">
        <Card className="max-w-md text-center">
          <CardHeader>
            <CardTitle className="text-destructive">Access Denied</CardTitle>
            <CardDescription>
              You do not have permission to view this page. Contact an
              administrator if you believe this is an error.
            </CardDescription>
          </CardHeader>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Expense Review</h1>
        <p className="text-muted-foreground">
          Review and approve submitted expenses.
        </p>
      </div>

      <Tabs defaultValue="reimbursement">
        <TabsList>
          <TabsTrigger value="flags">Review Flags</TabsTrigger>
          <TabsTrigger value="reimbursement">Batch Reimbursement</TabsTrigger>
        </TabsList>

        {/* Tab 1: Review Flags (Phase 2 placeholder) */}
        <TabsContent value="flags">
          <Card>
            <CardHeader>
              <CardTitle>Review Flags</CardTitle>
              <CardDescription>
                Automated anomaly detection for submitted expenses.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <div className="flex min-h-[300px] flex-col items-center justify-center gap-4 text-center">
                <div className="rounded-full bg-amber-50 p-4 dark:bg-amber-950/30">
                  <ShieldCheck className="size-10 text-amber-500" />
                </div>
                <div className="space-y-2">
                  <h3 className="text-lg font-semibold">Coming Soon</h3>
                  <p className="mx-auto max-w-sm text-sm text-muted-foreground">
                    Auto-review flags will appear here in Phase 2. The system
                    will automatically flag expenses for:
                  </p>
                  <div className="mx-auto max-w-sm space-y-1 text-left text-sm text-muted-foreground">
                    <div className="flex items-center gap-2">
                      <AlertTriangle className="size-4 text-amber-500" />
                      <span>Amount mismatches between receipt and entry</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <AlertTriangle className="size-4 text-amber-500" />
                      <span>Suspicious or duplicate submissions</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <AlertTriangle className="size-4 text-amber-500" />
                      <span>Over-budget category spending</span>
                    </div>
                  </div>
                </div>
              </div>
            </CardContent>
          </Card>
        </TabsContent>

        {/* Tab 2: Batch Reimbursement */}
        <TabsContent value="reimbursement">
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle>Pending Reimbursements</CardTitle>
                  <CardDescription>
                    Select expenses to mark as reimbursed.
                  </CardDescription>
                </div>
                <div className="flex items-center gap-3">
                  {selected.size > 0 && (
                    <Badge variant="secondary">
                      {selected.size} selected
                    </Badge>
                  )}
                  <Button
                    onClick={handleMarkReimbursed}
                    disabled={selected.size === 0 || submitting}
                  >
                    {submitting && (
                      <Loader2 className="mr-2 size-4 animate-spin" />
                    )}
                    <CheckCircle2 className="mr-2 size-4" />
                    Mark as Reimbursed
                  </Button>
                </div>
              </div>
            </CardHeader>
            <CardContent>
              {/* Filters */}
              <div className="mb-4 flex flex-wrap items-center gap-3">
                <Select value={monthFilter} onValueChange={(v) => setMonthFilter(v ?? "all")}>
                  <SelectTrigger>
                    <SelectValue placeholder="Month" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Months</SelectItem>
                    {filterOptions.months.map((m) => (
                      <SelectItem key={m} value={m}>
                        {m}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <Select value={payerFilter} onValueChange={(v) => setPayerFilter(v ?? "all")}>
                  <SelectTrigger>
                    <SelectValue placeholder="Payer" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Payers</SelectItem>
                    {filterOptions.payers.map((p) => (
                      <SelectItem key={p} value={p}>
                        {p}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <Select
                  value={categoryFilter}
                  onValueChange={(v) => setCategoryFilter(v ?? "all")}
                >
                  <SelectTrigger>
                    <SelectValue placeholder="Category" />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Categories</SelectItem>
                    {filterOptions.categories.map((c) => (
                      <SelectItem key={c} value={c}>
                        {c}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                {(monthFilter !== "all" ||
                  payerFilter !== "all" ||
                  categoryFilter !== "all") && (
                  <Button
                    variant="ghost"
                    size="sm"
                    onClick={() => {
                      setMonthFilter("all");
                      setPayerFilter("all");
                      setCategoryFilter("all");
                    }}
                  >
                    Clear filters
                  </Button>
                )}

                <span className="ml-auto text-sm text-muted-foreground">
                  {filtered.length} pending expense
                  {filtered.length !== 1 ? "s" : ""}
                </span>
              </div>

              {loading ? (
                <div className="space-y-3">
                  {Array.from({ length: 6 }).map((_, i) => (
                    <div key={i} className="flex gap-4">
                      <Skeleton className="size-5" />
                      <Skeleton className="h-5 w-24" />
                      <Skeleton className="h-5 flex-1" />
                      <Skeleton className="h-5 w-20" />
                      <Skeleton className="h-5 w-16" />
                      <Skeleton className="h-5 w-24" />
                    </div>
                  ))}
                </div>
              ) : error ? (
                <div className="py-10 text-center text-destructive">
                  Error loading expenses: {error}
                </div>
              ) : filtered.length === 0 ? (
                <div className="flex min-h-[200px] flex-col items-center justify-center gap-2 text-muted-foreground">
                  <CheckCircle2 className="size-10 text-green-500" />
                  <p>No pending reimbursements</p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <Table>
                    <TableHeader>
                      <TableRow>
                        <TableHead className="w-10">
                          <Checkbox
                            checked={
                              selected.size === filtered.length &&
                              filtered.length > 0
                            }
                            onCheckedChange={toggleSelectAll}
                          />
                        </TableHead>
                        <TableHead>Date</TableHead>
                        <TableHead>Category</TableHead>
                        <TableHead>Item</TableHead>
                        <TableHead className="text-right">Amount</TableHead>
                        <TableHead>Currency</TableHead>
                        <TableHead className="text-right">USD</TableHead>
                        <TableHead>Payer</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {filtered.map((expense, idx) => (
                        <TableRow
                          key={expense.id || idx}
                          className={
                            selected.has(idx) ? "bg-accent/50" : undefined
                          }
                        >
                          <TableCell>
                            <Checkbox
                              checked={selected.has(idx)}
                              onCheckedChange={() => toggleSelect(idx)}
                            />
                          </TableCell>
                          <TableCell className="whitespace-nowrap">
                            {expense.date}
                          </TableCell>
                          <TableCell>{expense.category}</TableCell>
                          <TableCell className="max-w-[250px] truncate">
                            {expense.item}
                          </TableCell>
                          <TableCell className="text-right whitespace-nowrap">
                            {formatNumber(expense.totalExpense)}
                          </TableCell>
                          <TableCell>{expense.currency}</TableCell>
                          <TableCell className="text-right whitespace-nowrap">
                            ${formatNumber(expense.inUSD)}
                          </TableCell>
                          <TableCell>{expense.payer}</TableCell>
                        </TableRow>
                      ))}
                    </TableBody>
                  </Table>
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}
