import Anthropic from "@anthropic-ai/sdk";
import OpenAI from "openai";
import type {
  AIExtractionResult,
  AIClassificationResult,
  Expense,
} from "@/types";

// ---------------------------------------------------------------------------
// Default model
// ---------------------------------------------------------------------------

export const DEFAULT_MODEL = "moonshot-v1-128k-vision";

// ---------------------------------------------------------------------------
// Extraction prompt
// ---------------------------------------------------------------------------

const EXTRACTION_SYSTEM_PROMPT = `You are an expert receipt/invoice data extraction system. You extract structured data from receipt images in any language (Spanish, English, Chinese, etc.).

Extract the following fields from the receipt image:
- date: The transaction date in YYYY-MM-DD format
- amount: The total amount paid (numeric, no currency symbols)
- currency: The 3-letter ISO currency code (e.g. USD, COP, HKD, CNY, EUR)
- unit: The quantity of items/units purchased (default to 1 if not clear)
- merchant: The merchant/vendor/store name
- description_en: A concise description of the item(s)/service(s) in English
- description_es: A concise description of the item(s)/service(s) in Spanish
- confidence: An object with a confidence score (0 to 1) for each field above

Return ONLY valid JSON matching this exact schema, with no markdown formatting, no code fences, no explanation:
{
  "date": "YYYY-MM-DD",
  "amount": 0.00,
  "currency": "USD",
  "unit": 1,
  "merchant": "",
  "description_en": "",
  "description_es": "",
  "confidence": {
    "date": 0.0,
    "amount": 0.0,
    "currency": 0.0,
    "unit": 0.0,
    "merchant": 0.0,
    "description_en": 0.0,
    "description_es": 0.0
  }
}`;

// ---------------------------------------------------------------------------
// Classification prompt builder
// ---------------------------------------------------------------------------

function buildClassificationPrompt(
  extraction: AIExtractionResult,
  historicalData: Expense[],
  corrections: Record<string, Record<string, string>>
): string {
  const recentEntries = historicalData.slice(-20).map((e) => ({
    date: e.date,
    item: e.item,
    category: e.category,
    subCategory: e.subCategory,
    businessUnit: e.businessUnit,
    oneTimeRecurrent: e.oneTimeRecurrent,
    payer: e.payer,
    actualMonth: e.actualMonth,
    expenseType: e.expenseType,
  }));

  const correctionRules = Object.entries(corrections).map(
    ([pattern, fields]) => ({ pattern, fields })
  );

  return `You are an expert expense classification system. Based on the extracted receipt data and historical expense patterns, classify this expense.

Extracted receipt data:
${JSON.stringify(extraction, null, 2)}

Last 20 similar historical entries:
${JSON.stringify(recentEntries, null, 2)}

User correction rules (these override AI guesses - check these FIRST):
${JSON.stringify(correctionRules, null, 2)}

IMPORTANT RULES:
1. Check the correction rules first. If the merchant or description matches a correction pattern, use those corrected field values.
2. Salary/wage rule: If the date is between the 1st and 5th of the month AND the description suggests salary, wages, or payroll, set actualMonth to the PREVIOUS month number (e.g., if date is March 3rd, actualMonth = 2).
3. Use the historical data to infer the most likely values for each field based on similar past expenses.
4. oneTimeRecurrent must be either "One-time" or "Recurrent".

Classify into these fields:
- category: The expense category
- subCategory: The SUB SUB category (specific sub-classification)
- businessUnit: The business unit this expense belongs to
- oneTimeRecurrent: "One-time" or "Recurrent"
- payer: Who paid for this expense
- actualMonth: The actual accounting month (1-12), applying the salary rule if applicable
- expenseType: The type of expense
- confidence: An object with a confidence score (0 to 1) for each field above

Return ONLY valid JSON matching this exact schema, with no markdown formatting, no code fences, no explanation:
{
  "category": "",
  "subCategory": "",
  "businessUnit": "",
  "oneTimeRecurrent": "",
  "payer": "",
  "actualMonth": 0,
  "expenseType": "",
  "confidence": {
    "category": 0.0,
    "subCategory": 0.0,
    "businessUnit": 0.0,
    "oneTimeRecurrent": 0.0,
    "payer": 0.0,
    "actualMonth": 0.0,
    "expenseType": 0.0
  }
}`;
}

// ---------------------------------------------------------------------------
// JSON parsing helper
// ---------------------------------------------------------------------------

function parseJSON<T>(text: string): T {
  // Try direct parse first
  try {
    return JSON.parse(text) as T;
  } catch {
    // Try extracting JSON from markdown code fences
    const fenceMatch = text.match(/```(?:json)?\s*([\s\S]*?)```/);
    if (fenceMatch) {
      return JSON.parse(fenceMatch[1].trim()) as T;
    }
    // Try finding first { to last }
    const start = text.indexOf("{");
    const end = text.lastIndexOf("}");
    if (start !== -1 && end !== -1 && end > start) {
      return JSON.parse(text.slice(start, end + 1)) as T;
    }
    throw new Error("No valid JSON found in response");
  }
}

// ---------------------------------------------------------------------------
// Empty results (used on failure)
// ---------------------------------------------------------------------------

function emptyExtraction(): AIExtractionResult {
  return {
    date: "",
    amount: 0,
    currency: "",
    unit: 0,
    merchant: "",
    description_en: "",
    description_es: "",
    confidence: {
      date: 0,
      amount: 0,
      currency: 0,
      unit: 0,
      merchant: 0,
      description_en: 0,
      description_es: 0,
    },
  };
}

function emptyClassification(): AIClassificationResult {
  return {
    category: "",
    subCategory: "",
    businessUnit: "",
    oneTimeRecurrent: "",
    payer: "",
    actualMonth: 0,
    expenseType: "",
    confidence: {
      category: 0,
      subCategory: 0,
      businessUnit: 0,
      oneTimeRecurrent: 0,
      payer: 0,
      actualMonth: 0,
      expenseType: 0,
    },
  };
}

// ---------------------------------------------------------------------------
// extractReceiptData
// ---------------------------------------------------------------------------

export async function extractReceiptData(
  imageBase64: string,
  mimeType: string,
  model: string = DEFAULT_MODEL
): Promise<AIExtractionResult> {
  const maxAttempts = 2;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      let responseText: string;

      if (model.startsWith("claude")) {
        const client = new Anthropic({
          apiKey: process.env.ANTHROPIC_API_KEY,
        });

        const mediaType = mimeType as
          | "image/jpeg"
          | "image/png"
          | "image/gif"
          | "image/webp";

        const response = await client.messages.create({
          model,
          max_tokens: 1024,
          system: EXTRACTION_SYSTEM_PROMPT,
          messages: [
            {
              role: "user",
              content: [
                {
                  type: "image",
                  source: {
                    type: "base64",
                    media_type: mediaType,
                    data: imageBase64,
                  },
                },
                {
                  type: "text",
                  text: "Extract all receipt data from this image. Return only JSON.",
                },
              ],
            },
          ],
        });

        const textBlock = response.content.find((b) => b.type === "text");
        responseText = textBlock && "text" in textBlock ? textBlock.text : "";
      } else if (model.startsWith("gpt")) {
        const client = new OpenAI({
          apiKey: process.env.OPENAI_API_KEY,
        });

        const response = await client.chat.completions.create({
          model,
          max_tokens: 1024,
          messages: [
            { role: "system", content: EXTRACTION_SYSTEM_PROMPT },
            {
              role: "user",
              content: [
                {
                  type: "image_url",
                  image_url: {
                    url: `data:${mimeType};base64,${imageBase64}`,
                  },
                },
                {
                  type: "text",
                  text: "Extract all receipt data from this image. Return only JSON.",
                },
              ],
            },
          ],
        });

        responseText = response.choices[0]?.message?.content ?? "";
      } else if (model.startsWith("moonshot")) {
        // Kimi / Moonshot AI - uses OpenAI-compatible API
        const client = new OpenAI({
          apiKey: process.env.MOONSHOT_API_KEY,
          baseURL: "https://api.moonshot.cn/v1",
        });

        const response = await client.chat.completions.create({
          model,
          max_tokens: 1024,
          messages: [
            { role: "system", content: EXTRACTION_SYSTEM_PROMPT },
            {
              role: "user",
              content: [
                {
                  type: "image_url",
                  image_url: {
                    url: `data:${mimeType};base64,${imageBase64}`,
                  },
                },
                {
                  type: "text",
                  text: "Extract all receipt data from this image. Return only JSON.",
                },
              ],
            },
          ],
        });

        responseText = response.choices[0]?.message?.content ?? "";
      } else {
        throw new Error(`Unsupported model: ${model}`);
      }

      return parseJSON<AIExtractionResult>(responseText);
    } catch (error) {
      console.error(
        `extractReceiptData attempt ${attempt + 1} failed:`,
        error instanceof Error ? error.message : error
      );

      if (attempt === maxAttempts - 1) {
        return emptyExtraction();
      }
    }
  }

  return emptyExtraction();
}

// ---------------------------------------------------------------------------
// classifyExpense
// ---------------------------------------------------------------------------

export async function classifyExpense(
  extractionResult: AIExtractionResult,
  historicalData: Expense[],
  corrections: Record<string, Record<string, string>>,
  model: string = DEFAULT_MODEL
): Promise<AIClassificationResult> {
  const maxAttempts = 2;
  const prompt = buildClassificationPrompt(
    extractionResult,
    historicalData,
    corrections
  );

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    try {
      let responseText: string;

      if (model.startsWith("claude")) {
        const client = new Anthropic({
          apiKey: process.env.ANTHROPIC_API_KEY,
        });

        const response = await client.messages.create({
          model,
          max_tokens: 1024,
          messages: [
            {
              role: "user",
              content: prompt,
            },
          ],
        });

        const textBlock = response.content.find((b) => b.type === "text");
        responseText = textBlock && "text" in textBlock ? textBlock.text : "";
      } else if (model.startsWith("gpt")) {
        const client = new OpenAI({
          apiKey: process.env.OPENAI_API_KEY,
        });

        const response = await client.chat.completions.create({
          model,
          max_tokens: 1024,
          messages: [
            {
              role: "user",
              content: prompt,
            },
          ],
        });

        responseText = response.choices[0]?.message?.content ?? "";
      } else if (model.startsWith("moonshot")) {
        const client = new OpenAI({
          apiKey: process.env.MOONSHOT_API_KEY,
          baseURL: "https://api.moonshot.cn/v1",
        });

        const response = await client.chat.completions.create({
          model: model.replace("-vision", ""),
          max_tokens: 1024,
          messages: [
            {
              role: "user",
              content: prompt,
            },
          ],
        });

        responseText = response.choices[0]?.message?.content ?? "";
      } else {
        throw new Error(`Unsupported model: ${model}`);
      }

      return parseJSON<AIClassificationResult>(responseText);
    } catch (error) {
      console.error(
        `classifyExpense attempt ${attempt + 1} failed:`,
        error instanceof Error ? error.message : error
      );

      if (attempt === maxAttempts - 1) {
        return emptyClassification();
      }
    }
  }

  return emptyClassification();
}
