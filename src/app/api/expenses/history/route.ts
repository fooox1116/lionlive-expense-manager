import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getHistoricalExpenses } from "@/lib/google-sheets";
import type { Expense } from "@/types";

export async function GET(request: NextRequest) {
  // Auth check
  const session = await getServerSession(authOptions);
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const limit = Math.min(
      Math.max(parseInt(searchParams.get("limit") ?? "100") || 100, 1),
      1000
    );
    const monthFilter = searchParams.get("month")?.trim() || null;
    const categoryFilter = searchParams.get("category")?.trim() || null;
    const payerFilter = searchParams.get("payer")?.trim() || null;
    const statusFilter = searchParams.get("status")?.trim() || null;

    // Fetch historical expenses (get more than limit to allow filtering)
    const allExpenses = await getHistoricalExpenses(limit * 2);

    // Apply filters
    let filtered: Expense[] = allExpenses;

    if (monthFilter) {
      filtered = filtered.filter(
        (e) =>
          e.month.toLowerCase().includes(monthFilter.toLowerCase()) ||
          e.actualMonth === parseInt(monthFilter)
      );
    }

    if (categoryFilter) {
      filtered = filtered.filter(
        (e) => e.category.toLowerCase() === categoryFilter.toLowerCase()
      );
    }

    if (payerFilter) {
      filtered = filtered.filter(
        (e) => e.payer.toLowerCase() === payerFilter.toLowerCase()
      );
    }

    if (statusFilter) {
      filtered = filtered.filter(
        (e) =>
          e.reimbursementStatus.toLowerCase() === statusFilter.toLowerCase()
      );
    }

    // Apply limit after filtering
    const result = filtered.slice(-limit);

    return NextResponse.json({
      expenses: result,
      total: result.length,
    });
  } catch (error) {
    console.error(
      "Failed to fetch expense history:",
      error instanceof Error ? error.message : error
    );
    return NextResponse.json(
      { error: "Failed to fetch expense history" },
      { status: 500 }
    );
  }
}
