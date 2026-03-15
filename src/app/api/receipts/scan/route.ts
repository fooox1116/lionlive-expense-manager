import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import {
  extractReceiptData,
  classifyExpense,
  DEFAULT_MODEL,
} from "@/lib/ai-recognition";
import {
  getHistoricalExpenses,
  getAICorrections,
} from "@/lib/google-sheets";

const MAX_FILE_SIZE = 10 * 1024 * 1024; // 10 MB

const ALLOWED_MIME_TYPES = new Set([
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/webp",
  "application/pdf",
]);

export async function POST(request: NextRequest) {
  // Auth check
  const session = await getServerSession(authOptions);
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const formData = await request.formData();
    const file = formData.get("file") as File | null;
    const model = (formData.get("model") as string) ?? DEFAULT_MODEL;

    // Validate file exists
    if (!file) {
      return NextResponse.json(
        { error: "No file provided" },
        { status: 400 }
      );
    }

    // Validate mime type
    if (!ALLOWED_MIME_TYPES.has(file.type)) {
      return NextResponse.json(
        {
          error: `Unsupported file type: ${file.type}. Allowed: ${Array.from(ALLOWED_MIME_TYPES).join(", ")}`,
        },
        { status: 400 }
      );
    }

    // Validate file size
    if (file.size > MAX_FILE_SIZE) {
      return NextResponse.json(
        { error: "File size exceeds 10MB limit" },
        { status: 400 }
      );
    }

    // Convert file to base64
    const arrayBuffer = await file.arrayBuffer();
    const base64 = Buffer.from(arrayBuffer).toString("base64");

    // Step 1: Extract receipt data
    const extraction = await extractReceiptData(base64, file.type, model);

    // Step 2: Get historical data and corrections for classification
    const [historicalData, corrections] = await Promise.all([
      getHistoricalExpenses(50),
      getAICorrections(),
    ]);

    // Step 3: Classify the expense
    const classification = await classifyExpense(
      extraction,
      historicalData,
      corrections,
      model
    );

    return NextResponse.json({
      extraction,
      classification,
      model,
    });
  } catch (error) {
    console.error(
      "Receipt scan error:",
      error instanceof Error ? error.message : error
    );
    return NextResponse.json(
      { error: "Failed to process receipt" },
      { status: 500 }
    );
  }
}
