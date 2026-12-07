export type WorkspaceView = 'blueprint' | 'calculator' | 'csv-lab' | 'guide' | 'dashboard';

export type BlueprintLens = 'standard' | 'largeFile';

export interface NextMonthForecast {
  month: string;
  predicted_revenue: number;
}

export interface DashboardKpis {
  total_revenue: number;
  total_orders: number;
  total_customers: number;
  latest_churn_pct: number | null;
  forecast_accuracy_pct: number | null;
  next_month_forecast: NextMonthForecast | null;
}

export interface RollingRevenueRow {
  order_month: string;
  monthly_revenue: number;
  rolling_3mo_avg_revenue: number;
  mom_change: number | null;
}

export interface CohortRetentionRow {
  cohort_month: string;
  cohort_index: number;
  active_customers: number;
  cohort_customers: number;
  retention_pct: number;
}

export interface TopSegmentRow {
  category: string;
  region: string;
  segment_revenue: number;
  orders: number;
  customers: number;
  pct_of_total_revenue: number;
  revenue_rank: number;
}

export interface ChurnRow {
  order_month: string;
  prev_month_customers: number;
  retained_customers: number;
  churned_customers: number;
  churn_rate_pct: number;
}

export interface ForecastRow {
  order_date: string;
  revenue: number | null;
  forecast_revenue: number;
  type: 'actual' | 'forecast';
}

export interface DashboardPayload {
  kpis: DashboardKpis;
  rolling_revenue: RollingRevenueRow[];
  cohort_retention: CohortRetentionRow[];
  top_segments: TopSegmentRow[];
  churn: ChurnRow[];
  forecast: ForecastRow[];
}

export interface ActiveDatasetState {
  payload: DashboardPayload;
  sourceName: string;
  rowCount: number;
  isCustomEvaluation: boolean;
  evaluatedAt?: string;
}

export interface EtlAuditSummary {
  fileName: string;
  fileSizeBytes: number;
  rawRows: number;
  cleanRows: number;
  duplicatesRemoved: number;
  missingPricesImputed: number;
  negativeQuantitiesFixed: number;
  textFieldsNormalized: number;
  invalidRowsDropped: number;
  processingMs: number;
  schemaValid: boolean;
  missingColumns: string[];
  extraColumns: string[];
  previewRows: Array<Record<string, string | number>>;
}

export type CsvQualityMode = 'clean' | 'benchmark_dirty';

export type FileFormat = 'csv' | 'xlsx';
export type ProcessingEngine = 'streaming' | 'naive';
export type DatabaseMode = 'serverless' | 'rds_free_plan' | 'hybrid_postgres';

export interface BillTrapState {
  natGateway: boolean;
  rdsPublicIpv4: boolean;
  rdsMultiAz: boolean;
  unboundedLogs: boolean;
  publicS3Egress: boolean;
}

export interface CostSimulatorInputs {
  fileSizeMb: number;
  fileFormat: FileFormat;
  processingEngine: ProcessingEngine;
  uploadsPerMonth: number;
  lambdaMemoryMb: 512 | 1024 | 2048 | 3008;
  ephemeralStorageMb: 512 | 2048 | 4096;
  rawLifecycleEnabled: boolean;
  monthlyVisits: number;
  databaseMode: DatabaseMode;
  traps: BillTrapState;
}
