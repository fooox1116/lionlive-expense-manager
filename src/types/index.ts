/** Matches Google Sheet columns A through S, plus a generated UUID id */
export interface Expense {
  /** Column A – numeric month (1-12) */
  actualMonth: number;
  /** Column B – display month string, e.g. "January 2026" */
  month: string;
  /** Column C – date string, e.g. "2026-03-15" */
  date: string;
  /** Column D */
  category: string;
  /** Column E */
  businessUnit: string;
  /** Column F */
  subCategory: string;
  /** Column G – "One-time" | "Recurrent" */
  oneTimeRecurrent: string;
  /** Column H – Google Drive link to receipt(s) */
  receipts: string;
  /** Column I – item description in Spanish */
  itemSpanish: string;
  /** Column J – item description in English */
  item: string;
  /** Column K */
  pricePerUnit: number;
  /** Column L */
  unit: number;
  /** Column M */
  totalExpense: number;
  /** Column N – e.g. "CRC", "USD" */
  currency: string;
  /** Column O – amount converted to USD */
  inUSD: number;
  /** Column P */
  payer: string;
  /** Column Q */
  reimbursementStatus: string;
  /** Column R */
  reimbursementDate: string;
  /** Column S */
  expenseType: string;
  /** Generated UUID for internal tracking */
  id: string;
}

/** Result returned by AI receipt extraction */
export interface AIExtractionResult {
  date: string;
  amount: number;
  currency: string;
  unit: number;
  merchant: string;
  description_en: string;
  description_es: string;
  confidence: {
    date: number;
    amount: number;
    currency: number;
    unit: number;
    merchant: number;
    description_en: number;
    description_es: number;
  };
}

/** Result returned by AI expense classification */
export interface AIClassificationResult {
  category: string;
  subCategory: string;
  businessUnit: string;
  oneTimeRecurrent: string;
  payer: string;
  actualMonth: number;
  expenseType: string;
  confidence: {
    category: number;
    subCategory: number;
    businessUnit: number;
    oneTimeRecurrent: number;
    payer: number;
    actualMonth: number;
    expenseType: number;
  };
}

/** Dropdown option lists sourced from the Google Sheet */
export interface DropdownOptions {
  categories: string[];
  businessUnits: string[];
  subCategories: string[];
  payers: string[];
  expenseTypes: string[];
  currencies: string[];
}

export enum UserRole {
  SUBMITTER = "submitter",
  ADMIN = "admin",
}

/** Review flag for Phase 2 anomaly detection */
export interface ReviewFlag {
  type: "amount_mismatch" | "suspicious" | "over_budget";
  severity: "warning" | "critical";
  message: string;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  details: any;
}

/** Budget line item */
export interface BudgetItem {
  concept: string;
  amountLocal: number;
  amountUSD: number;
  notes: string;
}
