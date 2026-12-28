import { readSheet } from "read-excel-file/node";

import { DomainError } from "../../platform/errors";
import {
  ALLOWED_UPLOAD_CONTENT_TYPES,
  MAX_UPLOAD_BYTES,
} from "../files/fileSchemas";
import {
  MAX_IMPORT_CELL_LENGTH,
  MAX_IMPORT_COLUMNS,
  MAX_IMPORT_PARSE_MS,
  MAX_IMPORT_ROWS,
} from "./importSchemas";

export const IMPORT_FIELDS = [
  "fullName",
  "role",
  "email",
  "mobile",
  "joinedOn",
  "bankAccountName",
  "bankAccountNumber",
  "bankIfsc",
  "idNumber",
  "address",
] as const;

export type ImportField = (typeof IMPORT_FIELDS)[number];

export type ParsedImportRow = {
  readonly rowNo: number;
  readonly values: Partial<Record<ImportField, string>>;
};

type RawRow = {
  readonly rowNo: number;
  readonly cells: string[];
};

function validationError(
  path: string,
  code: string,
  message: string,
): DomainError {
  return new DomainError("VALIDATION_FAILED", message, {
    fields: [{ path, code, message }],
  });
}

function normalizeHeader(value: string): string {
  return value
    .toLowerCase()
    .replace(/[_-]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const HEADER_ALIASES: Readonly<Record<string, ImportField>> = {
  "full name": "fullName",
  fullname: "fullName",
  name: "fullName",
  "employee name": "fullName",
  "employee full name": "fullName",
  role: "role",
  userrole: "role",
  "user role": "role",
  "employee role": "role",
  email: "email",
  "email address": "email",
  "e mail": "email",
  mobile: "mobile",
  "mobile number": "mobile",
  mobilenumber: "mobile",
  phone: "mobile",
  "phone number": "mobile",
  contact: "mobile",
  "contact number": "mobile",
  cellphone: "mobile",
  "joining date": "joinedOn",
  joiningdate: "joinedOn",
  "joined on": "joinedOn",
  "date of joining": "joinedOn",
  "start date": "joinedOn",
  "bank account name": "bankAccountName",
  bankaccountname: "bankAccountName",
  "account holder name": "bankAccountName",
  "account name": "bankAccountName",
  "bank account number": "bankAccountNumber",
  bankaccountnumber: "bankAccountNumber",
  "account number": "bankAccountNumber",
  accountno: "bankAccountNumber",
  "bank account no": "bankAccountNumber",
  "account no": "bankAccountNumber",
  "ifsc code": "bankIfsc",
  ifsc: "bankIfsc",
  ifsccode: "bankIfsc",
  "aadhaar number": "idNumber",
  aadhaar: "idNumber",
  "aadhar number": "idNumber",
  aadhar: "idNumber",
  "id number": "idNumber",
  idnumber: "idNumber",
  "aadhaar no": "idNumber",
  address: "address",
  "current address": "address",
  "present address": "address",
};

const ROLE_ALIASES: Readonly<Record<string, string>> = {
  "super admin": "SUPER_ADMIN",
  superadmin: "SUPER_ADMIN",
  super_admin: "SUPER_ADMIN",
  admin: "ADMIN",
  supervisor: "SUPERVISOR",
  employee: "EMPLOYEE",
  viewer: "VIEWER",
  "view only": "VIEWER",
  viewonly: "VIEWER",
  "view only user": "VIEWER",
};

const DANGEROUS_PREFIX = /^[=+\-@]/;

function neutraliseFormula(value: string): string {
  if (DANGEROUS_PREFIX.test(value)) {
    return `'${value}`;
  }
  return value;
}

function normalizeRole(value: string): string {
  const alias = ROLE_ALIASES[value.trim().toLowerCase()];
  return alias ?? value;
}

function parseCsv(text: string, deadline: number): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  let quoteClosed = false;
  let fieldStarted = false;

  const pushField = () => {
    row.push(field);
    field = "";
    fieldStarted = false;
  };
  const finishRow = () => {
    rows.push(row);
    row = [];
  };

  for (let index = 0; index < text.length; index += 1) {
    if ((index & 0x3fff) === 0 && Date.now() > deadline) {
      throw validationError(
        "file",
        "PARSE_TIME_LIMIT",
        "Spreadsheet parsing exceeded the time limit.",
      );
    }
    const character = text[index]!;
    if (inQuotes) {
      if (character === '"') {
        if (text[index + 1] === '"') {
          field += '"';
          index += 1;
        } else {
          inQuotes = false;
          quoteClosed = true;
        }
      } else {
        field += character;
      }
      continue;
    }
    if (quoteClosed) {
      if (character === ",") {
        pushField();
        quoteClosed = false;
        continue;
      }
      if (character === "\n" || character === "\r") {
        pushField();
        finishRow();
        quoteClosed = false;
        if (character === "\r" && text[index + 1] === "\n") {
          index += 1;
        }
        continue;
      }
      throw validationError(
        "file",
        "INVALID_CSV",
        "Spreadsheet contains an invalid quoted field.",
      );
    }
    if (character === '"') {
      if (fieldStarted || field.length > 0) {
        throw validationError(
          "file",
          "INVALID_CSV",
          "Spreadsheet contains an unexpected quote.",
        );
      }
      inQuotes = true;
      fieldStarted = true;
      continue;
    }
    if (character === ",") {
      pushField();
      continue;
    }
    if (character === "\n" || character === "\r") {
      pushField();
      finishRow();
      if (character === "\r" && text[index + 1] === "\n") {
        index += 1;
      }
      continue;
    }
    field += character;
    fieldStarted = true;
  }

  if (inQuotes) {
    throw validationError(
      "file",
      "INVALID_CSV",
      "Spreadsheet contains an unterminated quoted field.",
    );
  }
  if (quoteClosed) {
    pushField();
    finishRow();
  } else if (field.length > 0 || fieldStarted || row.length > 0) {
    pushField();
    finishRow();
  }
  return rows;
}

function decodeCsv(buffer: Buffer): string {
  try {
    const text = new TextDecoder("utf-8", { fatal: true }).decode(buffer);
    return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
  } catch {
    throw validationError(
      "file",
      "INVALID_ENCODING",
      "CSV file must be valid UTF-8.",
    );
  }
}

function cellText(value: unknown): string {
  if (value === null || value === undefined) {
    return "";
  }
  if (value instanceof Date) {
    return Number.isNaN(value.getTime())
      ? ""
      : value.toISOString().slice(0, 10);
  }
  if (typeof value === "string") {
    return value;
  }
  if (typeof value === "number") {
    return Number.isFinite(value) ? String(value) : "";
  }
  if (typeof value === "boolean") {
    return value ? "true" : "false";
  }
  return "";
}

async function readWorkbookRows(
  buffer: Buffer,
  deadline: number,
): Promise<string[][]> {
  let sheetRows: unknown[][];
  try {
    sheetRows = await readSheet(buffer);
  } catch {
    throw validationError(
      "file",
      "INVALID_XLSX",
      "Spreadsheet could not be parsed.",
    );
  }
  if (Date.now() > deadline) {
    throw validationError(
      "file",
      "PARSE_TIME_LIMIT",
      "Spreadsheet parsing exceeded the time limit.",
    );
  }
  return sheetRows.map((row) =>
    Array.isArray(row) ? row.map((cell) => cellText(cell)) : [],
  );
}

function toRawRows(rows: string[][]): RawRow[] {
  return rows
    .map((cells, index) => ({ rowNo: index + 1, cells }))
    .filter((row) => row.cells.some((cell) => cell.trim().length > 0));
}

export async function parseSpreadsheet(
  contentType: string,
  buffer: Buffer,
): Promise<ParsedImportRow[]> {
  if (!ALLOWED_UPLOAD_CONTENT_TYPES.IMPORT.includes(contentType)) {
    throw validationError(
      "file",
      "UNSUPPORTED_TYPE",
      "File type is not supported for import.",
    );
  }
  if (buffer.length === 0) {
    throw validationError("file", "EMPTY_FILE", "Import file is empty.");
  }
  if (buffer.length > MAX_UPLOAD_BYTES.IMPORT) {
    throw validationError(
      "file",
      "SIZE_LIMIT",
      "Import file exceeds the size limit.",
    );
  }

  const deadline = Date.now() + MAX_IMPORT_PARSE_MS;
  const matrix =
    contentType === "text/csv"
      ? parseCsv(decodeCsv(buffer), deadline)
      : await readWorkbookRows(buffer, deadline);
  const rawRows = toRawRows(matrix);
  if (rawRows.length === 0) {
    throw validationError(
      "file",
      "EMPTY_FILE",
      "Import file contains no rows.",
    );
  }

  const headerRow = rawRows[0]!;
  if (headerRow.cells.length === 0) {
    throw validationError(
      "file",
      "MISSING_HEADER",
      "Spreadsheet header row is missing.",
    );
  }
  if (headerRow.cells.length > MAX_IMPORT_COLUMNS) {
    throw validationError(
      "file",
      "COLUMN_LIMIT",
      "Spreadsheet exceeds the column limit.",
    );
  }

  const columnFields: Array<ImportField | null> = headerRow.cells.map(
    (cell) => HEADER_ALIASES[normalizeHeader(cell)] ?? null,
  );
  const mappedFields = new Set(
    columnFields.filter((field): field is ImportField => field !== null),
  );
  const requiredFields: readonly ImportField[] = [
    "fullName",
    "role",
    "joinedOn",
  ];
  for (const field of requiredFields) {
    if (!mappedFields.has(field)) {
      throw validationError(
        "file",
        "MISSING_HEADER",
        `Spreadsheet header is missing required column: ${field}.`,
      );
    }
  }
  if (!mappedFields.has("email") && !mappedFields.has("mobile")) {
    throw validationError(
      "file",
      "MISSING_HEADER",
      "Spreadsheet header must include email or mobile.",
    );
  }

  const dataRows = rawRows.slice(1);
  if (dataRows.length === 0) {
    throw validationError(
      "file",
      "EMPTY_DATA",
      "Spreadsheet contains no data rows.",
    );
  }
  if (dataRows.length > MAX_IMPORT_ROWS) {
    throw validationError(
      "file",
      "ROW_LIMIT",
      `Spreadsheet exceeds the ${MAX_IMPORT_ROWS}-row limit.`,
    );
  }

  return dataRows.map((row) => {
    if (row.cells.length > MAX_IMPORT_COLUMNS) {
      throw validationError(
        "file",
        "COLUMN_LIMIT",
        "Spreadsheet exceeds the column limit.",
      );
    }
    const values: Partial<Record<ImportField, string>> = {};
    for (let index = 0; index < columnFields.length; index += 1) {
      const field = columnFields[index];
      if (!field) {
        continue;
      }
      const raw = row.cells[index];
      if (raw === undefined) {
        continue;
      }
      const trimmed = raw.trim();
      if (trimmed.length === 0) {
        continue;
      }
      if (trimmed.length > MAX_IMPORT_CELL_LENGTH) {
        throw validationError(
          "file",
          "CELL_LIMIT",
          "Spreadsheet cell exceeds the character limit.",
        );
      }
      let value = neutraliseFormula(trimmed);
      if (field === "role") {
        value = normalizeRole(value);
      }
      values[field] = value;
    }
    return { rowNo: row.rowNo, values };
  });
}
