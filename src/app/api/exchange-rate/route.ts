import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getExchangeRate } from "@/lib/exchange-rate";

export async function GET(request: NextRequest) {
  const session = await getServerSession(authOptions);
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const from = searchParams.get("from");
  const to = searchParams.get("to") ?? "USD";
  const amountStr = searchParams.get("amount");

  if (!from) {
    return NextResponse.json(
      { error: "Missing required query parameter: from" },
      { status: 400 }
    );
  }

  try {
    const rate = await getExchangeRate(from, to);

    const result: { from: string; to: string; rate: number; convertedAmount?: number } = {
      from: from.toUpperCase(),
      to: to.toUpperCase(),
      rate,
    };

    if (amountStr) {
      const amount = parseFloat(amountStr);
      if (!isNaN(amount)) {
        result.convertedAmount = Math.round(amount * rate * 100) / 100;
      }
    }

    return NextResponse.json(result);
  } catch (error) {
    console.error(
      "Exchange rate error:",
      error instanceof Error ? error.message : error
    );
    return NextResponse.json(
      { error: "Failed to fetch exchange rate" },
      { status: 500 }
    );
  }
}
