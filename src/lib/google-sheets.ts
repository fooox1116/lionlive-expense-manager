import { google, sheets_v4 } from 'googleapis';
import type { Expense, DropdownOptions, BudgetItem } from '@/types';

// ---------------------------------------------------------------------------
// Auth
// ---------------------------------------------------------------------------

let cachedAuth: InstanceType<typeof google.auth.JWT> | null = null;

export function getGoogleAuth(): InstanceType<typeof google.auth.JWT> {
  if (cachedAuth) return cachedAuth;

  const email = process.env.GOOGLE_SERVICE_ACCOUNT_EMAIL;
  const rawKey = process.env.GOOGLE_PRIVATE_KEY;

  if (!email || !rawKey) {
    throw new Error(
      'Missing GOOGLE_SERVICE_ACCOUNT_EMAIL or GOOGLE_PRIVATE_KEY env vars',
    );
  }

  // Handle escaped newlines that come from .env files
  const privateKey = rawKey.replace(/\\n/g, '\n');

  cachedAuth = new google.auth.JWT({
    email,
    key: privateKey,
    scopes: [
      'https://www.googleapis.com/auth/spreadsheets',
      'https://www.googleapis.com/auth/drive',
    ],
  });

  return cachedAuth;
}

function getSheetsClient(): sheets_v4.Sheets {
  return google.sheets({ version: 'v4', auth: getGoogleAuth() });
}

function getSheetId(): string {
  const id = process.env.GOOGLE_SHEET_ID;
  if (!id) throw new Error('Missing GOOGLE_SHEET_ID env var');
  return id;
}

// ---------------------------------------------------------------------------
// Sheet configuration
// ---------------------------------------------------------------------------

export const BOOKKEEPING_TAB = 'Bookkeeping';
export const AI_CORRECTIONS_TAB = 'AI_Corrections';

export const COLUMN_HEADERS = [
  'Actual Month',
  'Month',
  'Date',
  'Category',
  'Business Unit',
  'SUB SUB category',
  'One-time/Recurrent',
  'Receipts',
  'Item (Spanish)',
  'Item',
  'Price/Unit',
  'Unit',
  'Total Expense',
  'Currency',
  'In USD',
  'Payer',
  'Reimbursement Status',
  'Reimbursement Date',
  'Expense Type',
  'ID',
] as const;

// ---------------------------------------------------------------------------
// Header mapping (cached with 5-min TTL)
// ---------------------------------------------------------------------------

let headerCache: { map: Map<string, number>; ts: number } | null = null;
const HEADER_CACHE_TTL = 5 * 60 * 1000; // 5 minutes

export async function getHeaderMapping(): Promise<Map<string, number>> {
  if (headerCache && Date.now() - headerCache.ts < HEADER_CACHE_TTL) {
    return headerCache.map;
  }

  const sheets = getSheetsClient();
  const res = await sheets.spreadsheets.values.get({
    spreadsheetId: getSheetId(),
    range: `${BOOKKEEPING_TAB}!1:1`,
  });

  const headers = res.data.values?.[0] ?? [];
  const map = new Map<string, number>();
  headers.forEach((h: string, i: number) => {
    map.set(h.trim(), i);
  });

  headerCache = { map, ts: Date.now() };
  return map;
}

/** Force-clear the header cache (useful in tests). */
export function clearHeaderCache(): void {
  headerCache = null;
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

/**
 * Map a sheet row (array of cell values) to an Expense object using the
 * header mapping.
 */
function rowToExpense(
  row: string[],
  headerMap: Map<string, number>,
): Expense {
  const get = (header: string): string => {
    const idx = headerMap.get(header);
    if (idx === undefined) return '';
    return (row[idx] ?? '').toString();
  };

  const num = (header: string): number => {
    const v = get(header);
    const n = parseFloat(v);
    return isNaN(n) ? 0 : n;
  };

  return {
    actualMonth: num('Actual Month'),
    month: get('Month'),
    date: get('Date'),
    category: get('Category'),
    businessUnit: get('Business Unit'),
    subCategory: get('SUB SUB category'),
    oneTimeRecurrent: get('One-time/Recurrent'),
    receipts: get('Receipts'),
    itemSpanish: get('Item (Spanish)'),
    item: get('Item'),
    pricePerUnit: num('Price/Unit'),
    unit: num('Unit'),
    totalExpense: num('Total Expense'),
    currency: get('Currency'),
    inUSD: num('In USD'),
    payer: get('Payer'),
    reimbursementStatus: get('Reimbursement Status'),
    reimbursementDate: get('Reimbursement Date'),
    expenseType: get('Expense Type'),
    id: get('ID'),
  };
}

/**
 * Convert an Expense object into a row array ordered by header position.
 * Text values are prefixed with a single quote to prevent formula injection.
 */
function expenseToRow(
  expense: Expense,
  headerMap: Map<string, number>,
): (string | number)[] {
  const size = Math.max(...Array.from(headerMap.values())) + 1;
  const row: (string | number)[] = new Array(size).fill('');

  const fieldMap: Record<string, string | number> = {
    'Actual Month': expense.actualMonth,
    'Month': expense.month,
    'Date': expense.date,
    'Category': expense.category,
    'Business Unit': expense.businessUnit,
    'SUB SUB category': expense.subCategory,
    'One-time/Recurrent': expense.oneTimeRecurrent,
    'Receipts': expense.receipts,
    'Item (Spanish)': expense.itemSpanish,
    'Item': expense.item,
    'Price/Unit': expense.pricePerUnit,
    'Unit': expense.unit,
    'Total Expense': expense.totalExpense,
    'Currency': expense.currency,
    'In USD': expense.inUSD,
    'Payer': expense.payer,
    'Reimbursement Status': expense.reimbursementStatus,
    'Reimbursement Date': expense.reimbursementDate,
    'Expense Type': expense.expenseType,
    'ID': expense.id,
  };

  for (const [header, value] of Object.entries(fieldMap)) {
    const idx = headerMap.get(header);
    if (idx === undefined) continue;

    if (typeof value === 'string' && value.length > 0) {
      // Prefix with single quote to prevent Google Sheets formula injection
      row[idx] = `'${value}`;
    } else {
      row[idx] = value;
    }
  }

  return row;
}

/**
 * Sleep helper for exponential backoff.
 */
function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// ---------------------------------------------------------------------------
// getDropdownOptions
// ---------------------------------------------------------------------------

export async function getDropdownOptions(): Promise<DropdownOptions> {
  const sheets = getSheetsClient();
  const headerMap = await getHeaderMapping();

  const res = await sheets.spreadsheets.values.get({
    spreadsheetId: getSheetId(),
    range: `${BOOKKEEPING_TAB}`,
  });

  const rows = res.data.values ?? [];
  // Skip header row
  const dataRows = rows.slice(1);

  const unique = (header: string): string[] => {
    const idx = headerMap.get(header);
    if (idx === undefined) return [];
    const set = new Set<string>();
    for (const row of dataRows) {
      const v = (row[idx] ?? '').toString().trim();
      if (v) set.add(v);
    }
    return Array.from(set).sort();
  };

  const knownCurrencies = ['COP', 'HKD', 'USD', 'CNY', 'EUR'];
  const sheetCurrencies = unique('Currency');
  const allCurrencies = Array.from(
    new Set([...sheetCurrencies, ...knownCurrencies]),
  ).sort();

  return {
    categories: unique('Category'),
    businessUnits: unique('Business Unit'),
    subCategories: unique('SUB SUB category'),
    payers: unique('Payer'),
    expenseTypes: unique('Expense Type'),
    currencies: allCurrencies,
  };
}

// ---------------------------------------------------------------------------
// getHistoricalExpenses
// ---------------------------------------------------------------------------

export async function getHistoricalExpenses(
  limit: number = 100,
): Promise<Expense[]> {
  const sheets = getSheetsClient();
  const headerMap = await getHeaderMapping();

  const res = await sheets.spreadsheets.values.get({
    spreadsheetId: getSheetId(),
    range: `${BOOKKEEPING_TAB}`,
  });

  const rows = res.data.values ?? [];
  // Skip header row, take last `limit` rows
  const dataRows = rows.slice(1);
  const sliced = dataRows.slice(Math.max(0, dataRows.length - limit));

  return sliced.map((row) => rowToExpense(row, headerMap));
}

// ---------------------------------------------------------------------------
// appendExpense (with duplicate check & retry)
// ---------------------------------------------------------------------------

const MAX_RETRIES = 3;
const BASE_DELAY_MS = 500;

export async function appendExpense(expense: Expense): Promise<void> {
  const sheets = getSheetsClient();
  const sheetId = getSheetId();
  const headerMap = await getHeaderMapping();

  // Duplicate UUID check
  if (expense.id) {
    const idIdx = headerMap.get('ID');
    if (idIdx !== undefined) {
      const res = await sheets.spreadsheets.values.get({
        spreadsheetId: sheetId,
        range: `${BOOKKEEPING_TAB}`,
      });
      const rows = res.data.values ?? [];
      for (let i = 1; i < rows.length; i++) {
        if ((rows[i][idIdx] ?? '') === expense.id) {
          throw new Error(`Duplicate expense UUID: ${expense.id}`);
        }
      }
    }
  }

  const row = expenseToRow(expense, headerMap);

  let lastError: Error | null = null;
  for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
    try {
      await sheets.spreadsheets.values.append({
        spreadsheetId: sheetId,
        range: `${BOOKKEEPING_TAB}!A:T`,
        valueInputOption: 'USER_ENTERED',
        insertDataOption: 'INSERT_ROWS',
        requestBody: { values: [row] },
      });
      return; // success
    } catch (err) {
      lastError = err instanceof Error ? err : new Error(String(err));
      if (attempt < MAX_RETRIES - 1) {
        await sleep(BASE_DELAY_MS * Math.pow(2, attempt));
      }
    }
  }

  throw new Error(
    `Failed to append expense after ${MAX_RETRIES} attempts: ${lastError?.message}`,
  );
}

// ---------------------------------------------------------------------------
// appendExpenses (batch – individually for partial-failure resilience)
// ---------------------------------------------------------------------------

export async function appendExpenses(
  expenses: Expense[],
): Promise<{ succeeded: Expense[]; failed: Expense[] }> {
  const succeeded: Expense[] = [];
  const failed: Expense[] = [];

  for (const expense of expenses) {
    try {
      await appendExpense(expense);
      succeeded.push(expense);
    } catch {
      failed.push(expense);
    }
  }

  return { succeeded, failed };
}

// ---------------------------------------------------------------------------
// updateReimbursementStatus
// ---------------------------------------------------------------------------

export async function updateReimbursementStatus(
  rowIndices: number[],
  status: string,
  date: string,
): Promise<void> {
  if (rowIndices.length === 0) return;

  const sheets = getSheetsClient();
  const sheetId = getSheetId();
  const headerMap = await getHeaderMapping();

  const statusIdx = headerMap.get('Reimbursement Status');
  const dateIdx = headerMap.get('Reimbursement Date');

  if (statusIdx === undefined || dateIdx === undefined) {
    throw new Error('Could not find Reimbursement Status or Date columns');
  }

  // Column index → letter (0=A, 1=B, …)
  const colLetter = (idx: number): string => {
    let letter = '';
    let n = idx;
    while (n >= 0) {
      letter = String.fromCharCode((n % 26) + 65) + letter;
      n = Math.floor(n / 26) - 1;
    }
    return letter;
  };

  const statusCol = colLetter(statusIdx);
  const dateCol = colLetter(dateIdx);

  const data: sheets_v4.Schema$ValueRange[] = [];

  for (const rowIdx of rowIndices) {
    // rowIdx is 0-based data row; sheet row = rowIdx + 2 (1 for header, 1 for 0-index)
    const sheetRow = rowIdx + 2;
    data.push({
      range: `${BOOKKEEPING_TAB}!${statusCol}${sheetRow}`,
      values: [[status]],
    });
    data.push({
      range: `${BOOKKEEPING_TAB}!${dateCol}${sheetRow}`,
      values: [[date]],
    });
  }

  await sheets.spreadsheets.values.batchUpdate({
    spreadsheetId: sheetId,
    requestBody: {
      valueInputOption: 'USER_ENTERED',
      data,
    },
  });
}

// ---------------------------------------------------------------------------
// AI Corrections
// ---------------------------------------------------------------------------

export async function getAICorrections(): Promise<Record<string, Record<string, string>>> {
  const sheets = getSheetsClient();
  const sheetId = getSheetId();

  try {
    const res = await sheets.spreadsheets.values.get({
      spreadsheetId: sheetId,
      range: `${AI_CORRECTIONS_TAB}`,
    });

    const rows = res.data.values ?? [];
    if (rows.length <= 1) return {}; // no data (only header or empty)

    const headers = rows[0];
    const result: Record<string, Record<string, string>> = {};

    for (let i = 1; i < rows.length; i++) {
      const row = rows[i];
      const pattern = (row[0] ?? '').toString().trim();
      if (!pattern) continue;

      const correction: Record<string, string> = {};
      for (let j = 1; j < headers.length; j++) {
        const key = (headers[j] ?? '').toString().trim();
        const val = (row[j] ?? '').toString().trim();
        if (key && val) {
          correction[key] = val;
        }
      }
      result[pattern] = correction;
    }

    return result;
  } catch (err: unknown) {
    // If the tab doesn't exist, return empty object
    const message = err instanceof Error ? err.message : String(err);
    if (
      message.includes('Unable to parse range') ||
      message.includes('not found')
    ) {
      return {};
    }
    throw err;
  }
}

export async function saveAICorrection(
  pattern: string,
  correction: Record<string, string>,
): Promise<void> {
  const sheets = getSheetsClient();
  const sheetId = getSheetId();

  // Ensure the tab exists; create if not
  try {
    await sheets.spreadsheets.values.get({
      spreadsheetId: sheetId,
      range: `${AI_CORRECTIONS_TAB}!A1`,
    });
  } catch {
    // Tab doesn't exist – create it
    const spreadsheet = await sheets.spreadsheets.get({
      spreadsheetId: sheetId,
    });
    const existingTabs =
      spreadsheet.data.sheets?.map((s) => s.properties?.title) ?? [];

    if (!existingTabs.includes(AI_CORRECTIONS_TAB)) {
      await sheets.spreadsheets.batchUpdate({
        spreadsheetId: sheetId,
        requestBody: {
          requests: [
            {
              addSheet: {
                properties: { title: AI_CORRECTIONS_TAB },
              },
            },
          ],
        },
      });

      // Write header row
      const correctionKeys = Object.keys(correction);
      await sheets.spreadsheets.values.update({
        spreadsheetId: sheetId,
        range: `${AI_CORRECTIONS_TAB}!A1`,
        valueInputOption: 'RAW',
        requestBody: {
          values: [['Pattern', ...correctionKeys]],
        },
      });
    }
  }

  // Read existing headers to align columns
  const headerRes = await sheets.spreadsheets.values.get({
    spreadsheetId: sheetId,
    range: `${AI_CORRECTIONS_TAB}!1:1`,
  });

  const headers = headerRes.data.values?.[0] ?? ['Pattern'];
  const row: string[] = new Array(headers.length).fill('');
  row[0] = pattern;

  for (const [key, value] of Object.entries(correction)) {
    const idx = headers.indexOf(key);
    if (idx >= 0) {
      row[idx] = value;
    } else {
      // New column – extend headers
      headers.push(key);
      row.push(value);
    }
  }

  // If we added new columns, update the header row
  if (headers.length > (headerRes.data.values?.[0]?.length ?? 0)) {
    await sheets.spreadsheets.values.update({
      spreadsheetId: sheetId,
      range: `${AI_CORRECTIONS_TAB}!1:1`,
      valueInputOption: 'RAW',
      requestBody: { values: [headers] },
    });
  }

  await sheets.spreadsheets.values.append({
    spreadsheetId: sheetId,
    range: `${AI_CORRECTIONS_TAB}!A:A`,
    valueInputOption: 'RAW',
    insertDataOption: 'INSERT_ROWS',
    requestBody: { values: [row] },
  });
}

// ---------------------------------------------------------------------------
// getBudgetData
// ---------------------------------------------------------------------------

export async function getBudgetData(
  monthName: string,
): Promise<BudgetItem[]> {
  const sheets = getSheetsClient();
  const sheetId = getSheetId();
  const tabName = `${monthName} Budget`;

  try {
    const res = await sheets.spreadsheets.values.get({
      spreadsheetId: sheetId,
      range: tabName,
    });

    const rows = res.data.values ?? [];
    if (rows.length <= 1) return [];

    // Expect columns: Concept, Amount (Local), Amount (USD), Notes
    return rows.slice(1).map((row) => ({
      concept: (row[0] ?? '').toString().trim(),
      amountLocal: parseFloat(row[1]) || 0,
      amountUSD: parseFloat(row[2]) || 0,
      notes: (row[3] ?? '').toString().trim(),
    }));
  } catch (err: unknown) {
    const message = err instanceof Error ? err.message : String(err);
    if (
      message.includes('Unable to parse range') ||
      message.includes('not found')
    ) {
      return [];
    }
    throw err;
  }
}

// ---------------------------------------------------------------------------
// extendDropdownValidation
// ---------------------------------------------------------------------------

export async function extendDropdownValidation(
  column: string,
  newValue: string,
): Promise<void> {
  const sheets = getSheetsClient();
  const sheetId = getSheetId();
  const headerMap = await getHeaderMapping();

  const colIdx = headerMap.get(column);
  if (colIdx === undefined) {
    throw new Error(`Column "${column}" not found in header mapping`);
  }

  // Get the spreadsheet to find the sheet's numeric ID and existing validation
  const spreadsheet = await sheets.spreadsheets.get({
    spreadsheetId: sheetId,
    includeGridData: true,
    ranges: [`${BOOKKEEPING_TAB}!${colIdxToLetter(colIdx)}2:${colIdxToLetter(colIdx)}2`],
  });

  const sheet = spreadsheet.data.sheets?.[0];
  const numericSheetId = sheet?.properties?.sheetId ?? 0;

  // Try to read existing data validation from the first data cell
  const existingRule =
    sheet?.data?.[0]?.rowData?.[0]?.values?.[0]?.dataValidation;

  const existingValues: string[] = [];
  if (existingRule?.condition?.values) {
    for (const v of existingRule.condition.values) {
      if (v.userEnteredValue) {
        existingValues.push(v.userEnteredValue);
      }
    }
  }

  // Add new value if not already present
  if (!existingValues.includes(newValue)) {
    existingValues.push(newValue);
  }

  // Build updated validation rule
  const conditionValues = existingValues.map((v) => ({
    userEnteredValue: v,
  }));

  await sheets.spreadsheets.batchUpdate({
    spreadsheetId: sheetId,
    requestBody: {
      requests: [
        {
          setDataValidation: {
            range: {
              sheetId: numericSheetId,
              startColumnIndex: colIdx,
              endColumnIndex: colIdx + 1,
              startRowIndex: 1, // skip header
            },
            rule: {
              condition: {
                type: 'ONE_OF_LIST',
                values: conditionValues,
              },
              showCustomUi: true,
              strict: false,
            },
          },
        },
      ],
    },
  });
}

/**
 * Convert a 0-based column index to a spreadsheet column letter (0→A, 25→Z, 26→AA).
 */
function colIdxToLetter(idx: number): string {
  let letter = '';
  let n = idx;
  while (n >= 0) {
    letter = String.fromCharCode((n % 26) + 65) + letter;
    n = Math.floor(n / 26) - 1;
  }
  return letter;
}
