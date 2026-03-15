import { NextRequest, NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { uploadReceipt, deleteReceipt } from "@/lib/google-drive";
import {
  appendExpense,
  extendDropdownValidation,
  getDropdownOptions,
  saveAICorrection,
} from "@/lib/google-sheets";
import type { Expense } from "@/types";

interface SubmitRequestBody {
  expense: Expense;
  fileBase64: string;
  fileName: string;
  mimeType: string;
  /** Original AI values for correction tracking */
  aiOriginal?: Partial<Expense>;
}

export async function POST(request: NextRequest) {
  // Auth check
  const session = await getServerSession(authOptions);
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let uploadedFileId: string | null = null;

  try {
    const body = (await request.json()) as SubmitRequestBody;
    const { expense, fileBase64, fileName, mimeType, aiOriginal } = body;

    // Validate required fields
    if (!expense || !fileBase64 || !fileName || !mimeType) {
      return NextResponse.json(
        { error: "Missing required fields: expense, fileBase64, fileName, mimeType" },
        { status: 400 }
      );
    }

    if (!expense.date || !expense.item) {
      return NextResponse.json(
        { error: "Expense must have at least a date and item description" },
        { status: 400 }
      );
    }

    // Ensure the expense has an ID
    if (!expense.id) {
      expense.id = crypto.randomUUID();
    }

    // Step 1: Upload receipt to Google Drive
    const fileBuffer = Buffer.from(fileBase64, "base64");
    const { fileId, webViewLink } = await uploadReceipt(
      fileBuffer,
      fileName,
      mimeType
    );
    uploadedFileId = fileId;

    // Step 2: Set receipt link on expense
    expense.receipts = webViewLink;

    // Step 3: Append expense to Google Sheet
    try {
      await appendExpense(expense);
    } catch (sheetError) {
      // Rollback: delete the uploaded Drive file if sheet append fails
      console.error(
        "Sheet append failed, rolling back Drive upload:",
        sheetError instanceof Error ? sheetError.message : sheetError
      );
      try {
        await deleteReceipt(fileId);
      } catch (deleteError) {
        console.error(
          "Failed to rollback Drive file:",
          deleteError instanceof Error ? deleteError.message : deleteError
        );
      }
      throw sheetError;
    }

    // Step 4: Extend dropdown validation for any new values
    try {
      const currentOptions = await getDropdownOptions();
      const validationChecks: Array<{ column: string; value: string; existing: string[] }> = [
        { column: "Category", value: expense.category, existing: currentOptions.categories },
        { column: "Business Unit", value: expense.businessUnit, existing: currentOptions.businessUnits },
        { column: "SUB SUB category", value: expense.subCategory, existing: currentOptions.subCategories },
        { column: "Payer", value: expense.payer, existing: currentOptions.payers },
        { column: "Expense Type", value: expense.expenseType, existing: currentOptions.expenseTypes },
        { column: "Currency", value: expense.currency, existing: currentOptions.currencies },
      ];

      for (const check of validationChecks) {
        if (check.value && !check.existing.includes(check.value)) {
          await extendDropdownValidation(check.column, check.value);
        }
      }
    } catch (validationError) {
      // Non-critical: log but don't fail the request
      console.error(
        "Failed to extend dropdown validation:",
        validationError instanceof Error ? validationError.message : validationError
      );
    }

    // Step 5: Save AI correction if user modified AI suggestions
    if (aiOriginal) {
      try {
        const corrections: Record<string, string> = {};
        const fieldsToCompare: Array<{ key: keyof Expense; label: string }> = [
          { key: "category", label: "Category" },
          { key: "subCategory", label: "SUB SUB category" },
          { key: "businessUnit", label: "Business Unit" },
          { key: "oneTimeRecurrent", label: "One-time/Recurrent" },
          { key: "payer", label: "Payer" },
          { key: "expenseType", label: "Expense Type" },
          { key: "item", label: "Item" },
          { key: "itemSpanish", label: "Item (Spanish)" },
          { key: "currency", label: "Currency" },
        ];

        for (const field of fieldsToCompare) {
          const aiVal = aiOriginal[field.key];
          const userVal = expense[field.key];
          if (aiVal !== undefined && aiVal !== userVal) {
            corrections[field.label] = String(userVal);
          }
        }

        if (Object.keys(corrections).length > 0) {
          // Use the item description as the pattern key
          const pattern = expense.item || expense.itemSpanish || "unknown";
          await saveAICorrection(pattern, corrections);
        }
      } catch (correctionError) {
        // Non-critical: log but don't fail the request
        console.error(
          "Failed to save AI correction:",
          correctionError instanceof Error ? correctionError.message : correctionError
        );
      }
    }

    return NextResponse.json({
      success: true,
      expenseId: expense.id,
      receiptLink: webViewLink,
    });
  } catch (error) {
    console.error(
      "Expense submit error:",
      error instanceof Error ? error.message : error
    );
    return NextResponse.json(
      {
        error: "Failed to submit expense",
        details: error instanceof Error ? error.message : "Unknown error",
      },
      { status: 500 }
    );
  }
}
