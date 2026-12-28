import { z } from "zod";

import type { FieldError } from "../../platform/errors";

export const IMPORT_ACTIONS = ["CREATE", "UPDATE", "SKIP", "ERROR"] as const;

export type ImportAction = (typeof IMPORT_ACTIONS)[number];

export const MAX_IMPORT_ROWS = 1000;
export const MAX_IMPORT_COLUMNS = 50;
export const MAX_IMPORT_CELL_LENGTH = 2000;
export const MAX_IMPORT_PARSE_MS = 5000;

export const previewImportSchema = z.object({
  fileId: z.string().uuid("fileId must be a UUID."),
});

export const commitImportParamsSchema = z.object({
  batchId: z.string().uuid("batchId must be a UUID."),
});

export type PreviewImportInput = z.infer<typeof previewImportSchema>;
export type CommitImportParams = z.infer<typeof commitImportParamsSchema>;

export type ImportRowResult = {
  readonly rowNo: number;
  readonly action: ImportAction;
  readonly errors?: readonly FieldError[];
};

export type ImportPreview = {
  readonly batchId: string;
  readonly rows: ImportRowResult[];
  readonly createCount: number;
  readonly updateCount: number;
  readonly skipCount: number;
};

export type ImportServiceContext = {
  readonly requestId: string;
  readonly now?: Date;
};
