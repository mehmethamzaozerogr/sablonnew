const BYTES_IN_MEGABYTE = 1024 * 1024;

export const XLSX_UPLOAD_ACCEPT = ".xlsx,.xls";
export const XLSX_UPLOAD_ALLOWED_EXTENSIONS = [".xlsx", ".xls"] as const;
export const XLSX_UPLOAD_MAX_BYTES = 20 * BYTES_IN_MEGABYTE;
export const XLSX_UPLOAD_MAX_MB = XLSX_UPLOAD_MAX_BYTES / BYTES_IN_MEGABYTE;
export const XLSX_SERVER_ACTIONS_BODY_SIZE_LIMIT_MB = 22;
export const XLSX_SERVER_ACTIONS_BODY_SIZE_LIMIT = `${XLSX_SERVER_ACTIONS_BODY_SIZE_LIMIT_MB}mb`;

type FileLike = {
  name: string;
  size: number;
};

export type XlsxUploadValidationIssue = {
  error: string;
  detail: string;
};

export function formatXlsxUploadLimitLabel() {
  return `${XLSX_UPLOAD_MAX_MB} MB`;
}

export function isAcceptedXlsxFileName(fileName: string) {
  const normalizedFileName = fileName.toLowerCase();
  return XLSX_UPLOAD_ALLOWED_EXTENSIONS.some((extension) => normalizedFileName.endsWith(extension));
}

export function validateXlsxUploadFile(file: FileLike): XlsxUploadValidationIssue | null {
  if (!isAcceptedXlsxFileName(file.name)) {
    return {
      error: "Unsupported file type",
      detail: "Only .xlsx and .xls files are accepted.",
    };
  }

  if (file.size > XLSX_UPLOAD_MAX_BYTES) {
    return {
      error: "File is too large",
      detail: `The maximum file size is ${formatXlsxUploadLimitLabel()}.`,
    };
  }

  return null;
}
