"use client";

import { useEffect, useState } from "react";
import { useSession } from "next-auth/react";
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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import {
  ClipboardList,
  DollarSign,
  Clock,
  PlusCircle,
  History,
} from "lucide-react";

function formatNumber(n: number): string {
  return n.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
}

function getCurrentMonthName(): string {
  return new Date().toLocaleString("en-US", { month: "long", year: "numeric" });
}

export default function DashboardPage() {
  const { data: session } = useSession();
  const router = useRouter();
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [allExpenses, setAllExpenses] = useState<Expense[]>([]);
  const [loading, setLoading] = useState(true);

  const userName = session?.user?.name?.split(" ")[0] || "there";
  const currentMonth = getCurrentMonthName();

  useEffect(() => {
    async function fetchData() {
      try {
        // Fetch recent expenses for the table + stats
        const res = await fetch("/api/expenses/history?limit=500");
        if (!res.ok) throw new Error("Failed to fetch");
        const data = await res.json();
        const all: Expense[] = data.expenses ?? [];
        setAllExpenses(all);

        // Last 5 for the table
        setExpenses(all.slice(-5).reverse());
      } catch {
        // Silently handle - we show empty states
      } finally {
        setLoading(false);
      }
    }
    fetchData();
  }, []);

  // Stats
  const thisMonthExpenses = allExpenses.filter(
    (e) => e.month === currentMonth
  );
  const thisMonthCount = thisMonthExpenses.length;
  const thisMonthTotal = thisMonthExpenses.reduce(
    (sum, e) => sum + e.inUSD,
    0
  );
  const pendingCount = allExpenses.filter(
    (e) => e.reimbursementStatus.toLowerCase() !== "yes"
  ).length;

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-bold tracking-tight">
          Welcome back, {userName}
        </h1>
        <p className="text-muted-foreground">
          Here is an overview of your expense activity.
        </p>
      </div>

      {/* Stats Cards */}
      <div className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              Expenses This Month
            </CardTitle>
            <ClipboardList className="size-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            {loading ? (
              <div className="space-y-2">
                <Skeleton className="h-7 w-20" />
                <Skeleton className="h-4 w-32" />
              </div>
            ) : (
              <>
                <div className="text-2xl font-bold">
                  {thisMonthCount}
                </div>
                <CardDescription className="mt-1">
                  ${formatNumber(thisMonthTotal)} USD total
                </CardDescription>
              </>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              Pending Reimbursement
            </CardTitle>
            <Clock className="size-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            {loading ? (
              <div className="space-y-2">
                <Skeleton className="h-7 w-16" />
                <Skeleton className="h-4 w-28" />
              </div>
            ) : (
              <>
                <div className="text-2xl font-bold">{pendingCount}</div>
                <CardDescription className="mt-1">
                  {pendingCount === 0
                    ? "All caught up!"
                    : "Awaiting approval"}
                </CardDescription>
              </>
            )}
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">
              Budget Utilization
            </CardTitle>
            <DollarSign className="size-4 text-muted-foreground" />
          </CardHeader>
          <CardContent>
            {loading ? (
              <div className="space-y-2">
                <Skeleton className="h-7 w-16" />
                <Skeleton className="h-4 w-28" />
              </div>
            ) : (
              <>
                <div className="text-2xl font-bold">--</div>
                <CardDescription className="mt-1">
                  Budget data coming soon
                </CardDescription>
              </>
            )}
          </CardContent>
        </Card>
      </div>

      {/* Quick Actions */}
      <div className="flex gap-3">
        <Button onClick={() => router.push("/submit")}>
          <PlusCircle className="mr-2 size-4" />
          Submit New Expense
        </Button>
        <Button variant="outline" onClick={() => router.push("/history")}>
          <History className="mr-2 size-4" />
          View History
        </Button>
      </div>

      {/* Recent Submissions */}
      <Card>
        <CardHeader>
          <CardTitle>Recent Submissions</CardTitle>
          <CardDescription>Your last 5 expense submissions.</CardDescription>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="space-y-3">
              {Array.from({ length: 5 }).map((_, i) => (
                <div key={i} className="flex gap-4">
                  <Skeleton className="h-5 w-24" />
                  <Skeleton className="h-5 flex-1" />
                  <Skeleton className="h-5 w-20" />
                  <Skeleton className="h-5 w-20" />
                </div>
              ))}
            </div>
          ) : expenses.length === 0 ? (
            <div className="flex min-h-[120px] items-center justify-center text-muted-foreground">
              No expenses submitted yet. Get started by submitting your first
              expense.
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Date</TableHead>
                  <TableHead>Item</TableHead>
                  <TableHead className="text-right">Amount (USD)</TableHead>
                  <TableHead>Status</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {expenses.map((expense, idx) => {
                  const isReimbursed =
                    expense.reimbursementStatus.toLowerCase() === "yes";
                  return (
                    <TableRow key={expense.id || idx}>
                      <TableCell className="whitespace-nowrap">
                        {expense.date}
                      </TableCell>
                      <TableCell className="max-w-[300px] truncate">
                        {expense.item}
                      </TableCell>
                      <TableCell className="text-right whitespace-nowrap">
                        ${formatNumber(expense.inUSD)}
                      </TableCell>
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
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
