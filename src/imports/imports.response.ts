export interface ImportSummaryResponse {
  rows: number;
  withSubscription: number;
  openingBalanceTotal: string;
}

export interface ImportRowErrorResponse {
  row: number;
  field: string;
  message: string;
}

export interface ImportMembersResponse {
  dryRun: boolean;
  ok: boolean;
  imported: number;
  summary: ImportSummaryResponse;
  errors: ImportRowErrorResponse[];
}
