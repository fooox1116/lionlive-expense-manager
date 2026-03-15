"use client";

import { useEffect, useState, useMemo, useCallback } from "react";
import { useRouter } from "next/navigation";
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
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  MoreHorizontal,
  Copy,
  ExternalLink,
  ArrowUpDown,
  ChevronDown,
} from "lucide-react";

type SortKey =
  | "date"
  | "category"
  | "item"
  | "totalExpense"
  | "currency"
  | "inUSD"
  | "payer"
  | "reimbursementStatus";
type SortDir = "asc" | "desc";

const PAGE_SIZE = 25;

function formatNumber(n: number): string {
  return n.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

export default function HistoryPage() {
  const router = useRouter();
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Filters
  const [monthFilter, setMonthFilter] = useState("all");
  const [categoryFilter, setCategoryFilter] = useState("all");
  const [payerFilter, setPayerFilter] = useState("all");
  const [statusFilter, setStatusFilter] = useState("all");

  // Sort
  const [sortKey, setSortKey] = useState<SortKey>("date");
  const [sortDir, setSortDir] = useState<SortDir>("desc");

  // Pagination
  const [visibleCount, setVisibleCount] = useState(PAGE_SIZE);

  useEffect(() => {
    async function fetchExpenses() {
      try {
        const res = await fetch("/api/expenses/history?limit=500");
        if (!res.ok) throw new Error("Failed to fetch expenses");
        const data = await res.json();
        setExpenses(data.expenses ?? []);
      } catch (err) {
        setError(err instanceof Error ? err.message : "Unknown error");
      } finally {
        setLoading(false);
      }
    }
    fetchExpenses();
  }, []);

  // Derive unique filter options from data
  const filterOptions = useMemo(() => {
    const months = new Set<string>();
    const categories = new Set<string>();
    const payers = new Set<string>();
    for (const e of expenses) {
      if (e.month) months.add(e.month);
      if (e.category) categories.add(e.category);
      if (e.payer) payers.add(e.payer);
    }
    return {
      months: Array.from(months).sort(),
      categories: Array.from(categories).sort(),
      payers: Array.from(payers).sort(),
    };
  }, [expenses]);

  // Filter + sort
  const filtered = useMemo(() => {
    let result = [...expenses];

    if (monthFilter !== "all") {
      result = result.filter((e) => e.month === monthFilter);
    }
    if (categoryFilter !== "all") {
      result = result.filter((e) => e.category === categoryFilter);
    }
    if (payerFilter !== "all") {
      result = result.filter((e) => e.payer === payerFilter);
    }
    if (statusFilter !== "all") {
      if (statusFilter === "reimbursed") {
        result = result.filter(
          (e) => e.reimbursementStatus.toLowerCase() === "yes"
        );
      } else {
        result = result.filter(
          (e) => e.reimbursementStatus.toLowerCase() !== "yes"
        );
      }
    }

    // Sort
    result.sort((a, b) => {
      let cmp = 0;
      const aVal = a[sortKey];
      const bVal = b[sortKey];

      if (typeof aVal === "number" && typeof bVal === "number") {
        cmp = aVal - bVal;
      } else {
        cmp = String(aVal).localeCompare(String(bVal));
      }

      return sortDir === "asc" ? cmp : -cmp;
    });

    return result;
  }, [expenses, monthFilter, categoryFilter, payerFilter, statusFilter, sortKey, sortDir]);

  const visible = filtered.slice(0, visibleCount);
  const hasMore = visibleCount < filtered.length;

  const toggleSort = useCallback(
    (key: SortKey) => {
      if (sortKey === key) {
        setSortDir((d) => (d === "asc" ? "desc" : "asc"));
      } else {
        setSortKey(key);
        setSortDir("asc");
      }
    },
    [sortKey]
  );

  function handleClone(expense: Expense, rowIndex: number) {
    // Store expense data in sessionStorage for the submit form to pick up
    sessionStorage.setItem("cloneExpense", JSON.stringify(expense));
    router.push(`/submit?clone=${rowIndex}`);
  }

  function handleViewReceipt(receipts: string) {
    if (receipts) {
      window.open(receipts, "_blank", "noopener,noreferrer");
    }
  }

  function SortableHeader({
    label,
    sortKeyName,
    className,
  }: {
    label: string;
    sortKeyName: SortKey;
    className?: string;
  }) {
    return (
      <TableHead className={className}>
        <button
          type="button"
          className="inline-flex items-center gap-1 hover:text-foreground"
          onClick={() => toggleSort(sortKeyName)}
        >
          {label}
          <ArrowUpDown className="size-3" />
          {sortKey === sortKeyName && (
            <ChevronDown
              className={`size-3 transition-transform ${
                sortDir === "asc" ? "rotate-180" : ""
              }`}
            />
          )}
        </button>
      </TableHead>
    );
  }

  if (error) {
    return (
      <div className="space-y-8">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Expense History</h1>
          <p className="text-muted-foreground">
            View and manage your submitted expenses.
          </p>
        </div>
        <Card>
          <CardContent className="py-10 text-center text-destructive">
            Error loading expenses: {error}
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">Expense History</h1>
        <p className="text-muted-foreground">
          View and manage your submitted expenses.
        </p>
      </div>

      {/* Filters Bar */}
      <div className="flex flex-wrap items-center gap-3">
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

        <Select value={categoryFilter} onValueChange={(v) => setCategoryFilter(v ?? "all")}>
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

        <Select value={statusFilter} onValueChange={(v) => setStatusFilter(v ?? "all")}>
          <SelectTrigger>
            <SelectValue placeholder="Status" />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All Statuses</SelectItem>
            <SelectItem value="reimbursed">Reimbursed</SelectItem>
            <SelectItem value="pending">Pending</SelectItem>
          </SelectContent>
        </Select>

        {(monthFilter !== "all" ||
          categoryFilter !== "all" ||
          payerFilter !== "all" ||
          statusFilter !== "all") && (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              setMonthFilter("all");
              setCategoryFilter("all");
              setPayerFilter("all");
              setStatusFilter("all");
            }}
          >
            Clear filters
          </Button>
        )}

        <span className="ml-auto text-sm text-muted-foreground">
          {filtered.length} expense{filtered.length !== 1 ? "s" : ""}
        </span>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>All Expenses</CardTitle>
          <CardDescription>
            A list of all your submitted expense reports.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="space-y-3">
              {Array.from({ length: 8 }).map((_, i) => (
                <div key={i} className="flex gap-4">
                  <Skeleton className="h-5 w-24" />
                  <Skeleton className="h-5 w-28" />
                  <Skeleton className="h-5 flex-1" />
                  <Skeleton className="h-5 w-20" />
                  <Skeleton className="h-5 w-16" />
                  <Skeleton className="h-5 w-20" />
                  <Skeleton className="h-5 w-24" />
                  <Skeleton className="h-5 w-20" />
                </div>
              ))}
            </div>
          ) : filtered.length === 0 ? (
            <div className="flex min-h-[200px] items-center justify-center text-muted-foreground">
              No expenses found
            </div>
          ) : (
            <>
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader>
                    <TableRow>
                      <SortableHeader label="Date" sortKeyName="date" />
                      <SortableHeader label="Category" sortKeyName="category" />
                      <SortableHeader label="Item" sortKeyName="item" />
                      <SortableHeader
                        label="Amount"
                        sortKeyName="totalExpense"
                        className="text-right"
                      />
                      <SortableHeader label="Currency" sortKeyName="currency" />
                      <SortableHeader
                        label="USD"
                        sortKeyName="inUSD"
                        className="text-right"
                      />
                      <SortableHeader label="Payer" sortKeyName="payer" />
                      <SortableHeader
                        label="Status"
                        sortKeyName="reimbursementStatus"
                      />
                      <TableHead className="w-10" />
                    </TableRow>
                  </TableHeader>
                  <TableBody>
                    {visible.map((expense, idx) => {
                      const isReimbursed =
                        expense.reimbursementStatus.toLowerCase() === "yes";
                      // Find the original index in the full expenses array
                      const originalIndex = expenses.indexOf(expense);

                      return (
                        <TableRow key={expense.id || idx}>
                          <TableCell className="whitespace-nowrap">
                            {expense.date}
                          </TableCell>
                          <TableCell>{expense.category}</TableCell>
                          <TableCell className="max-w-[300px] truncate">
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
                          <TableCell>
                            <Badge
                              variant={isReimbursed ? "default" : "secondary"}
                              className={
                                isReimbursed
                                  ? "bg-green-100 text-green-800 dark:bg-green-900/30 dark:text-green-400"
                                  : "bg-gray-100 text-gray-600 dark:bg-gray-800 dark:text-gray-400"
                              }
                            >
                              {isReimbursed ? "Reimbursed" : "Pending"}
                            </Badge>
                          </TableCell>
                          <TableCell>
                            <DropdownMenu>
                              <DropdownMenuTrigger
                                render={
                                  <Button
                                    variant="ghost"
                                    className="size-8 p-0"
                                  >
                                    <MoreHorizontal className="size-4" />
                                    <span className="sr-only">Actions</span>
                                  </Button>
                                }
                              />
                              <DropdownMenuContent align="end">
                                <DropdownMenuItem
                                  onClick={() =>
                                    handleClone(expense, originalIndex)
                                  }
                                >
                                  <Copy className="mr-2 size-4" />
                                  Clone
                                </DropdownMenuItem>
                                <DropdownMenuItem
                                  disabled={!expense.receipts}
                                  onClick={() =>
                                    handleViewReceipt(expense.receipts)
                                  }
                                >
                                  <ExternalLink className="mr-2 size-4" />
                                  View Receipt
                                </DropdownMenuItem>
                              </DropdownMenuContent>
                            </DropdownMenu>
                          </TableCell>
                        </TableRow>
                      );
                    })}
                  </TableBody>
                </Table>
              </div>

              {hasMore && (
                <div className="mt-4 flex justify-center">
                  <Button
                    variant="outline"
                    onClick={() =>
                      setVisibleCount((c) => c + PAGE_SIZE)
                    }
                  >
                    Load more ({filtered.length - visibleCount} remaining)
                  </Button>
                </div>
              )}
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
