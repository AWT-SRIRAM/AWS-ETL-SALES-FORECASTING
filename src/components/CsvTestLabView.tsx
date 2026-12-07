import { useRef, useState } from 'react';
import {
  ArrowUpRight,
  CheckCircle2,
  Download,
  FileSpreadsheet,
  Play,
  RotateCcw,
  Upload,
  XCircle,
} from 'lucide-react';
import {
  CSV_SCHEMA_SPECS,
  evaluateCsvPipeline,
  generateEcommerceCsv,
} from '../lib/csvEngine';
import type { ActiveDatasetState, CsvQualityMode, DashboardPayload, EtlAuditSummary, WorkspaceView } from '../types';

interface CsvTestLabViewProps {
  activeDataset: ActiveDatasetState | null;
  onApplyEvaluatedDataset: (payload: DashboardPayload, sourceName: string, rowCount: number) => void;
  onResetToRepoDefault: () => void;
  onNavigate: (view: WorkspaceView) => void;
}

function triggerCsvDownload(csvText: string, fileName: string) {
  const blob = new Blob([csvText], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
}

function fmtBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(2)} MB`;
}

function fmtUsd(v: number | null | undefined): string {
  if (v == null) return '—';
  return `$${Number(v).toLocaleString(undefined, { maximumFractionDigits: 0 })}`;
}

export function CsvTestLabView({
  activeDataset,
  onApplyEvaluatedDataset,
  onResetToRepoDefault,
  onNavigate,
}: CsvTestLabViewProps) {
  const [rowCount, setRowCount] = useState<number>(11500);
  const [qualityMode, setQualityMode] = useState<CsvQualityMode>('clean');
  const [isDragging, setIsDragging] = useState(false);
  const [isRunning, setIsRunning] = useState(false);
  const [audit, setAudit] = useState<EtlAuditSummary | null>(null);
  const [evaluatedPayload, setEvaluatedPayload] = useState<DashboardPayload | null>(null);
  const [downloadNote, setDownloadNote] = useState<string>('');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const estimatedKb = Math.round((rowCount * 80) / 1024);

  const handleDownloadPerfectTemplate = () => {
    const csv = generateEcommerceCsv({ rowCount: 100, qualityMode: 'clean', seed: 101 });
    triggerCsvDownload(csv, 'perfect_format_sample.csv');
    setDownloadNote('Downloaded perfect_format_sample.csv (100 clean schema-validated rows)');
  };

  const handleDownloadEvalCsv = () => {
    const csv = generateEcommerceCsv({ rowCount, qualityMode, seed: 2026 });
    const suffix = qualityMode === 'clean' ? 'perfect_clean' : 'etl_benchmark_dirty';
    const fileName = `ecommerce_transactions_${rowCount}_${suffix}.csv`;
    triggerCsvDownload(csv, fileName);
    setDownloadNote(`Downloaded ${fileName} (${rowCount.toLocaleString()} rows · ${fmtBytes(csv.length)})`);
  };

  const runEvaluation = (csvText: string, fileName: string, fileSizeBytes: number) => {
    setIsRunning(true);
    window.setTimeout(() => {
      const result = evaluateCsvPipeline(csvText, fileName, fileSizeBytes);
      setAudit(result.audit);
      setEvaluatedPayload(result.payload);
      if (result.payload && result.audit.schemaValid) {
        onApplyEvaluatedDataset(result.payload, fileName, result.audit.cleanRows);
      }
      setIsRunning(false);
    }, 30);
  };

  const handleGenerateAndEvaluate = () => {
    const csv = generateEcommerceCsv({ rowCount, qualityMode, seed: 2026 });
    const suffix = qualityMode === 'clean' ? 'clean' : 'benchmark_dirty';
    const fileName = `generated_${rowCount}_${suffix}.csv`;
    runEvaluation(csv, fileName, csv.length);
  };

  const handleFileSelected = (file: File | undefined) => {
    if (!file) return;
    const reader = new FileReader();
    reader.onload = () => {
      const text = typeof reader.result === 'string' ? reader.result : '';
      runEvaluation(text, file.name, file.size);
    };
    reader.readAsText(file);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="max-w-3xl space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Perfect-Format CSV Generator &amp; 11K–12K Live Evaluator
          </h1>
          <p className="text-sm text-slate-600">
            Download a validated perfect-format template or an 11,000–12,000 record evaluation CSV ready for AWS S3
            upload, and run the exact repository ETL, SQL analytics, and next-month forecast live right here.
          </p>
        </div>
        {activeDataset?.isCustomEvaluation && (
          <button
            type="button"
            onClick={onResetToRepoDefault}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            <span>Reset Dashboard to Repo Default</span>
          </button>
        )}
      </div>

      {/* Generator & Dropzone Row */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-stretch">
        {/* Left: CSV Generator Controls */}
        <div className="xl:col-span-6 bg-white border border-slate-200 rounded-lg p-6 flex flex-col justify-between gap-5">
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 className="text-base font-semibold text-slate-900">Generate &amp; Download Test CSV Files</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Pre-built copies are also saved in your repo under <code className="font-mono">data/</code> for direct AWS CLI S3 upload.
                </p>
              </div>
              <FileSpreadsheet className="w-5 h-5 text-slate-400 shrink-0" />
            </div>

            {/* Row Count Slider (11,000 - 12,000) */}
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="eval-row-count" className="font-medium text-slate-700">
                  Evaluation Dataset Row Count (11K–12K)
                </label>
                <span className="font-mono tabular-nums font-semibold text-slate-900">
                  {rowCount.toLocaleString()} rows · ~{(estimatedKb / 1024).toFixed(2)} MB
                </span>
              </div>
              <input
                id="eval-row-count"
                type="range"
                min={11000}
                max={12000}
                step={100}
                value={rowCount}
                onChange={(e) => setRowCount(Number(e.target.value))}
                className="w-full accent-[#0284C7] cursor-pointer"
              />
              <div className="flex justify-between text-[11px] font-mono text-slate-400">
                <span>11,000 rows</span>
                <span>11,500 rows</span>
                <span>12,000 rows</span>
              </div>
            </div>

            {/* Quality Mode Toggle */}
            <div className="space-y-1.5">
              <span className="text-xs font-medium text-slate-700 block">Data Quality Profile</span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setQualityMode('clean')}
                  className={`p-3 text-left rounded-md border transition-colors cursor-pointer ${
                    qualityMode === 'clean'
                      ? 'bg-sky-50/70 border-[#0284C7]'
                      : 'bg-white border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <div className="text-xs font-semibold text-slate-900">Perfect Clean Format (0% Defects)</div>
                  <div className="text-[11px] text-slate-600 mt-0.5">
                    Zero missing prices, positive quantities, canonical Title Case, zero duplicates.
                  </div>
                </button>
                <button
                  type="button"
                  onClick={() => setQualityMode('benchmark_dirty')}
                  className={`p-3 text-left rounded-md border transition-colors cursor-pointer ${
                    qualityMode === 'benchmark_dirty'
                      ? 'bg-sky-50/70 border-[#0284C7]'
                      : 'bg-white border-slate-200 hover:bg-slate-50'
                  }`}
                >
                  <div className="text-xs font-semibold text-slate-900">ETL Stress Test (~3% Dirty + Dupes)</div>
                  <div className="text-[11px] text-slate-600 mt-0.5">
                    Injects blank prices, negative quantities, messy casing &amp; 40 exact duplicates.
                  </div>
                </button>
              </div>
            </div>
          </div>

          <div className="space-y-3 pt-4 border-t border-slate-100">
            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={handleDownloadEvalCsv}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#0284C7] hover:bg-sky-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download {rowCount.toLocaleString()}-Row CSV</span>
              </button>

              <button
                type="button"
                onClick={handleDownloadPerfectTemplate}
                className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Download Perfect Template (100 Rows)</span>
              </button>

              <a
                href="./data/test_transactions_11500.csv"
                download="test_transactions_11500.csv"
                className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#0284C7] hover:text-sky-800 whitespace-nowrap shrink-0"
              >
                <span>Repo File (11,500)</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </a>
            </div>

            {downloadNote && (
              <div className="text-xs text-emerald-700 font-medium">{downloadNote}</div>
            )}
          </div>
        </div>

        {/* Right: Live Pipeline Evaluator Dropzone */}
        <div className="xl:col-span-6 bg-white border border-slate-200 rounded-lg p-6 flex flex-col justify-between gap-5">
          <div className="space-y-3">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Live ETL &amp; Forecast Evaluator</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Upload any CSV or run an instant evaluation on {rowCount.toLocaleString()} generated records to verify
                cleaning rules, cohort metrics, and next-month revenue forecast before pushing to AWS S3.
              </p>
            </div>

            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                handleFileSelected(e.dataTransfer.files?.[0]);
              }}
              onClick={() => fileInputRef.current?.click()}
              className={`border-2 border-dashed rounded-lg p-7 text-center transition-colors cursor-pointer ${
                isDragging
                  ? 'border-[#0284C7] bg-sky-50/60'
                  : 'border-slate-300 bg-[#F8FAFC] hover:border-slate-400'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                accept=".csv,text/csv"
                className="hidden"
                onChange={(e) => handleFileSelected(e.target.files?.[0])}
              />
              <Upload className="w-6 h-6 text-slate-400 mx-auto" />
              <div className="text-sm font-medium text-slate-900 mt-2">
                Drop a .csv file here, or click to browse
              </div>
              <p className="text-xs text-slate-500 mt-1">
                Runs 100% locally in your browser at $0.00 cost · Parity with <code className="font-mono">etl_pipeline.py</code> &amp;{' '}
                <code className="font-mono">forecast_sales.py</code>
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-slate-100">
            <button
              type="button"
              disabled={isRunning}
              onClick={handleGenerateAndEvaluate}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 disabled:opacity-60 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Play className="w-3.5 h-3.5" />
              <span>
                {isRunning
                  ? 'Running ETL & Forecast...'
                  : `Generate & Evaluate ${rowCount.toLocaleString()} Rows Now`}
              </span>
            </button>

            {evaluatedPayload && audit?.schemaValid && (
              <button
                type="button"
                onClick={() => onNavigate('dashboard')}
                className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-[#0284C7] bg-sky-50 hover:bg-sky-100 border border-sky-200 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
              >
                <span>Inspect Evaluated Run in Live Dashboard</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            )}
          </div>
        </div>
      </div>

      {/* Live ETL Audit Results */}
      {audit && (
        <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100">
            <div className="flex items-start gap-2.5">
              {audit.schemaValid ? (
                <CheckCircle2 className="w-5 h-5 text-emerald-600 mt-0.5 shrink-0" />
              ) : (
                <XCircle className="w-5 h-5 text-red-600 mt-0.5 shrink-0" />
              )}
              <div>
                <h2 className="text-base font-semibold text-slate-900">
                  {audit.schemaValid ? 'Schema Validated & Pipeline Evaluated' : 'Schema Validation Failed'}
                </h2>
                <div className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
                  {audit.fileName} · {fmtBytes(audit.fileSizeBytes)} · Completed in {audit.processingMs} ms
                </div>
              </div>
            </div>

            {evaluatedPayload && (
              <div className="text-right font-mono tabular-nums">
                <div className="text-[11px] text-slate-500">Next-Month Forecast (OLS)</div>
                <div className="text-base font-semibold text-slate-900">
                  {fmtUsd(evaluatedPayload.kpis.next_month_forecast?.predicted_revenue)}
                  {evaluatedPayload.kpis.next_month_forecast && (
                    <span className="text-xs font-normal text-slate-500 ml-1.5">
                      ({evaluatedPayload.kpis.next_month_forecast.month.slice(0, 7)})
                    </span>
                  )}
                </div>
              </div>
            )}
          </div>

          {!audit.schemaValid ? (
            <div className="p-4 rounded-md bg-red-50 border border-red-200 text-xs text-red-900 space-y-1">
              <div className="font-semibold">Missing Required Columns:</div>
              <div className="font-mono">{audit.missingColumns.join(', ')}</div>
              <p className="text-red-800 pt-1">
                Download the Perfect-Format Template above to see the exact 9 required headers.
              </p>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-4">
                <div className="border border-slate-200 rounded-md p-3">
                  <div className="text-[11px] text-slate-500">Raw Rows Read</div>
                  <div className="font-mono tabular-nums text-lg font-semibold text-slate-900 mt-0.5">
                    {audit.rawRows.toLocaleString()}
                  </div>
                </div>
                <div className="border border-slate-200 rounded-md p-3">
                  <div className="text-[11px] text-slate-500">Clean Rows Loaded</div>
                  <div className="font-mono tabular-nums text-lg font-semibold text-emerald-700 mt-0.5">
                    {audit.cleanRows.toLocaleString()}
                  </div>
                </div>
                <div className="border border-slate-200 rounded-md p-3">
                  <div className="text-[11px] text-slate-500">Duplicates Removed</div>
                  <div className="font-mono tabular-nums text-lg font-semibold text-slate-900 mt-0.5">
                    {audit.duplicatesRemoved.toLocaleString()}
                  </div>
                </div>
                <div className="border border-slate-200 rounded-md p-3">
                  <div className="text-[11px] text-slate-500">Prices Imputed</div>
                  <div className="font-mono tabular-nums text-lg font-semibold text-slate-900 mt-0.5">
                    {audit.missingPricesImputed.toLocaleString()}
                  </div>
                </div>
                <div className="border border-slate-200 rounded-md p-3">
                  <div className="text-[11px] text-slate-500">Neg. Qty Fixed</div>
                  <div className="font-mono tabular-nums text-lg font-semibold text-slate-900 mt-0.5">
                    {audit.negativeQuantitiesFixed.toLocaleString()}
                  </div>
                </div>
                <div className="border border-slate-200 rounded-md p-3">
                  <div className="text-[11px] text-slate-500">Text Normalized</div>
                  <div className="font-mono tabular-nums text-lg font-semibold text-slate-900 mt-0.5">
                    {audit.textFieldsNormalized.toLocaleString()}
                  </div>
                </div>
              </div>

              {/* Cleaned Preview Table */}
              {audit.previewRows.length > 0 && (
                <div className="space-y-2">
                  <div className="text-xs font-semibold text-slate-800">
                    Cleaned Output Preview (First {audit.previewRows.length} Rows · Derived Revenue Included)
                  </div>
                  <div className="overflow-x-auto border border-slate-200 rounded-md">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-50 border-b border-slate-200 text-slate-600">
                          <th className="py-2.5 px-3 font-semibold">order_id</th>
                          <th className="py-2.5 px-3 font-semibold">customer_id</th>
                          <th className="py-2.5 px-3 font-semibold">order_date</th>
                          <th className="py-2.5 px-3 font-semibold">category</th>
                          <th className="py-2.5 px-3 font-semibold">product</th>
                          <th className="py-2.5 px-3 font-semibold text-right">qty</th>
                          <th className="py-2.5 px-3 font-semibold text-right">unit_price</th>
                          <th className="py-2.5 px-3 font-semibold text-right">revenue</th>
                          <th className="py-2.5 px-3 font-semibold">region</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                        {audit.previewRows.map((row, idx) => (
                          <tr key={`${row.order_id}-${idx}`} className="hover:bg-slate-50/70">
                            <td className="py-2 px-3 text-slate-900">{row.order_id}</td>
                            <td className="py-2 px-3 text-slate-700">{row.customer_id}</td>
                            <td className="py-2 px-3 text-slate-700">{row.order_date}</td>
                            <td className="py-2 px-3 font-sans text-slate-800">{row.category}</td>
                            <td className="py-2 px-3 font-sans text-slate-700">{row.product}</td>
                            <td className="py-2 px-3 text-right text-slate-900">{row.quantity}</td>
                            <td className="py-2 px-3 text-right text-slate-700">${Number(row.unit_price).toFixed(2)}</td>
                            <td className="py-2 px-3 text-right font-semibold text-emerald-700">
                              ${Number(row.revenue).toFixed(2)}
                            </td>
                            <td className="py-2 px-3 font-sans text-slate-700">{row.region}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              )}
            </>
          )}
        </section>
      )}

      {/* 9-Column Perfect CSV Schema Contract */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200">
          <h2 className="text-base font-semibold text-slate-900">
            Perfect-Format CSV Schema Contract (9 Required Columns)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Exact headers expected by <code className="font-mono">etl/etl_pipeline.py</code>,{' '}
            <code className="font-mono">sql/analysis_queries.sql</code>, and the AWS Lambda streaming handler.
          </p>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <th className="py-3 px-4 font-semibold">Column Header</th>
                <th className="py-3 px-4 font-semibold">Type</th>
                <th className="py-3 px-4 font-semibold">Valid Example</th>
                <th className="py-3 px-4 font-semibold">Format Rules</th>
                <th className="py-3 px-4 font-semibold">Automatic ETL Handling</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {CSV_SCHEMA_SPECS.map((col) => (
                <tr key={col.name} className="hover:bg-slate-50/70">
                  <td className="py-3 px-4 font-mono font-semibold text-slate-900">{col.name}</td>
                  <td className="py-3 px-4 text-slate-600 whitespace-nowrap">{col.type}</td>
                  <td className="py-3 px-4 font-mono text-[#0284C7] whitespace-nowrap">{col.example}</td>
                  <td className="py-3 px-4 text-slate-700">{col.rules}</td>
                  <td className="py-3 px-4 text-slate-600">{col.etlHandling}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
