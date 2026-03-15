import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { updateReimbursementStatus } from "@/lib/google-sheets";

export async function PATCH(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Admin-only check
  const role = (session.user as { role?: string }).role;
  if (role !== "admin") {
    return NextResponse.json({ error: "Forbidden: admin only" }, { status: 403 });
  }

  try {
    const body = await request.json();
    const { rowIndices } = body as { rowIndices: number[] };

    if (!Array.isArray(rowIndices) || rowIndices.length === 0) {
      return NextResponse.json(
        { error: "rowIndices must be a non-empty array of numbers" },
        { status: 400 }
      );
    }

    // Validate all indices are numbers
    for (const idx of rowIndices) {
      if (typeof idx !== "number" || idx < 0) {
        return NextResponse.json(
          { error: "Each rowIndex must be a non-negative number" },
          { status: 400 }
        );
      }
    }

    const today = new Date().toISOString().split("T")[0];
    await updateReimbursementStatus(rowIndices, "Yes", today);

    return NextResponse.json({
      success: true,
      updated: rowIndices.length,
      date: today,
    });
  } catch (error) {
    console.error(
      "Failed to update reimbursement status:",
      error instanceof Error ? error.message : error
    );
    return NextResponse.json(
      { error: "Failed to update reimbursement status" },
      { status: 500 }
    );
  }
}
