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

interface BatchItem {
  expense: Expense;
  fileBase64: string;
  fileName: string;
  mimeType: string;
  aiOriginal?: Partial<Expense>;
}

interface BatchResult {
  index: number;
  success: boolean;
  expenseId?: string;
  receiptLink?: string;
  error?: string;
}

export async function POST(request: NextRequest) {
  // Auth check
  const session = await getServerSession(authOptions);
  if (!session?.user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const body = (await request.json()) as { items: BatchItem[] };
    const { items } = body;

    if (!items || !Array.isArray(items) || items.length === 0) {
      return NextResponse.json(
        { error: "Request must include a non-empty 'items' array" },
        { status: 400 }
      );
    }

    if (items.length > 50) {
      return NextResponse.json(
        { error: "Maximum 50 items per batch" },
        { status: 400 }
      );
    }

    // Fetch current dropdown options once for all items
    let currentOptions = await getDropdownOptions();

    const results: BatchResult[] = [];

    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      let uploadedFileId: string | null = null;

      try {
        const { expense, fileBase64, fileName, mimeType, aiOriginal } = item;

        if (!expense || !fileBase64 || !fileName || !mimeType) {
          results.push({
            index: i,
            success: false,
            error: "Missing required fields",
          });
          continue;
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
          // Rollback: delete the uploaded Drive file
          try {
            await deleteReceipt(fileId);
          } catch (deleteError) {
            console.error(
              `Batch item ${i}: Failed to rollback Drive file:`,
              deleteError instanceof Error ? deleteError.message : deleteError
            );
          }
          throw sheetError;
        }

        // Step 4: Extend dropdown validation for new values (non-critical)
        try {
          const validationChecks: Array<{ column: string; value: string; existing: string[] }> = [
            { column: "Category", value: expense.category, existing: currentOptions.categories },
            { column: "Business Unit", value: expense.businessUnit, existing: currentOptions.businessUnits },
            { column: "SUB SUB category", value: expense.subCategory, existing: currentOptions.subCategories },
            { column: "Payer", value: expense.payer, existing: currentOptions.payers },
            { column: "Expense Type", value: expense.expenseType, existing: currentOptions.expenseTypes },
            { column: "Currency", value: expense.currency, existing: currentOptions.currencies },
          ];

          let optionsChanged = false;
          for (const check of validationChecks) {
            if (check.value && !check.existing.includes(check.value)) {
              await extendDropdownValidation(check.column, check.value);
              optionsChanged = true;
            }
          }

          // Refresh options if we added new values (for subsequent items)
          if (optionsChanged) {
            currentOptions = await getDropdownOptions();
          }
        } catch (validationError) {
          console.error(
            `Batch item ${i}: Failed to extend dropdown validation:`,
            validationError instanceof Error ? validationError.message : validationError
          );
        }

        // Step 5: Save AI correction if applicable (non-critical)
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
              const pattern = expense.item || expense.itemSpanish || "unknown";
              await saveAICorrection(pattern, corrections);
            }
          } catch (correctionError) {
            console.error(
              `Batch item ${i}: Failed to save AI correction:`,
              correctionError instanceof Error ? correctionError.message : correctionError
            );
          }
        }

        results.push({
          index: i,
          success: true,
          expenseId: expense.id,
          receiptLink: webViewLink,
        });
      } catch (error) {
        console.error(
          `Batch item ${i} failed:`,
          error instanceof Error ? error.message : error
        );
        results.push({
          index: i,
          success: false,
          error: error instanceof Error ? error.message : "Unknown error",
        });
      }
    }

    const succeeded = results.filter((r) => r.success).length;
    const failed = results.filter((r) => !r.success).length;

    return NextResponse.json({
      results,
      summary: { total: items.length, succeeded, failed },
    });
  } catch (error) {
    console.error(
      "Batch submit error:",
      error instanceof Error ? error.message : error
    );
    return NextResponse.json(
      {
        error: "Failed to process batch submission",
        details: error instanceof Error ? error.message : "Unknown error",
      },
      { status: 500 }
    );
  }
}
