export type FieldIssue = {
  readonly path: string;
  readonly code: string;
  readonly message: string;
};

export type FormError = {
  readonly code: string;
  readonly message: string;
  readonly fields?: readonly FieldIssue[];
  readonly details?: Record<string, unknown>;
};

export type FormState<T = unknown> =
  | { readonly status: "idle" }
  | { readonly status: "success"; readonly requestId: string; readonly data: T }
  | { readonly status: "error"; readonly requestId: string; readonly error: FormError };

export const IDLE_FORM_STATE: FormState<never> = { status: "idle" };

export type ImportRowView = {
  readonly rowNo: number;
  readonly action: string;
  readonly errors?: readonly FieldIssue[];
};

export type ImportPreviewView = {
  readonly batchId: string;
  readonly rows: readonly ImportRowView[];
  readonly createCount: number;
  readonly updateCount: number;
  readonly skipCount: number;
};

export type UploadImportData = {
  readonly preview: ImportPreviewView;
  readonly fileId: string;
};
