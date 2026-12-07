import { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, ShieldAlert } from 'lucide-react';
import { simulateAwsCosts } from '../lib/costEngine';
import type { BillTrapState, CostSimulatorInputs, DatabaseMode, FileFormat, ProcessingEngine } from '../types';

const DEFAULT_INPUTS: CostSimulatorInputs = {
  fileSizeMb: 1,
  fileFormat: 'csv',
  processingEngine: 'streaming',
  uploadsPerMonth: 30,
  lambdaMemoryMb: 512,
  ephemeralStorageMb: 512,
  rawLifecycleEnabled: true,
  monthlyVisits: 2500,
  databaseMode: 'serverless',
  traps: {
    natGateway: false,
    rdsPublicIpv4: false,
    rdsMultiAz: false,
    unboundedLogs: false,
    publicS3Egress: false,
  },
};

interface PresetDef {
  id: string;
  label: string;
  apply: Partial<CostSimulatorInputs>;
}

const PRESETS: PresetDef[] = [
  {
    id: 'repo-11k',
    label: '11.5K Repo CSV (~1 MB)',
    apply: {
      fileSizeMb: 1,
      fileFormat: 'csv',
      processingEngine: 'streaming',
      uploadsPerMonth: 30,
      lambdaMemoryMb: 512,
      ephemeralStorageMb: 512,
      rawLifecycleEnabled: true,
    },
  },
  {
    id: 'csv-100',
    label: '100 MB CSV Upload',
    apply: {
      fileSizeMb: 100,
      fileFormat: 'csv',
      processingEngine: 'streaming',
      uploadsPerMonth: 15,
      lambdaMemoryMb: 2048,
      ephemeralStorageMb: 2048,
      rawLifecycleEnabled: true,
    },
  },
  {
    id: 'csv-500',
    label: '500 MB CSV Upload',
    apply: {
      fileSizeMb: 500,
      fileFormat: 'csv',
      processingEngine: 'streaming',
      uploadsPerMonth: 10,
      lambdaMemoryMb: 3008,
      ephemeralStorageMb: 2048,
      rawLifecycleEnabled: true,
    },
  },
  {
    id: 'xlsx-100',
    label: '100 MB Excel (.xlsx)',
    apply: {
      fileSizeMb: 100,
      fileFormat: 'xlsx',
      processingEngine: 'streaming',
      uploadsPerMonth: 10,
      lambdaMemoryMb: 2048,
      ephemeralStorageMb: 2048,
      rawLifecycleEnabled: true,
    },
  },
  {
    id: 'xlsx-500',
    label: '500 MB Excel (.xlsx)',
    apply: {
      fileSizeMb: 500,
      fileFormat: 'xlsx',
      processingEngine: 'streaming',
      uploadsPerMonth: 5,
      lambdaMemoryMb: 3008,
      ephemeralStorageMb: 4096,
      rawLifecycleEnabled: true,
    },
  },
];

const TRAP_OPTIONS: Array<{ key: keyof BillTrapState; label: string; impact: string }> = [
  { key: 'natGateway', label: 'Attach Lambda to VPC NAT Gateway', impact: '+$32.85/mo' },
  { key: 'rdsPublicIpv4', label: 'Assign Public IPv4 to RDS / EC2', impact: '+$3.65/mo' },
  { key: 'rdsMultiAz', label: 'Enable RDS Multi-AZ Standby', impact: '+$15.50/mo' },
  { key: 'unboundedLogs', label: 'Print CSV rows + Never-Expire CloudWatch Logs', impact: '+$4.20/mo' },
  { key: 'publicS3Egress', label: 'Serve Dashboard via Public S3 (Skip CloudFront)', impact: '+$1.80+/mo' },
];

function fmtUsd(v: number): string {
  return `$${v.toFixed(2)}`;
}

export function CostCalculatorView() {
  const [inputs, setInputs] = useState<CostSimulatorInputs>(DEFAULT_INPUTS);
  const [activePreset, setActivePreset] = useState<string>('repo-11k');

  const result = useMemo(() => simulateAwsCosts(inputs), [inputs]);

  const applyPreset = (preset: PresetDef) => {
    setActivePreset(preset.id);
    setInputs((prev) => ({
      ...prev,
      ...preset.apply,
    }));
  };

  const updateField = <K extends keyof CostSimulatorInputs>(key: K, value: CostSimulatorInputs[K]) => {
    setActivePreset('');
    setInputs((prev) => ({ ...prev, [key]: value }));
  };

  const toggleTrap = (key: keyof BillTrapState) => {
    setInputs((prev) => ({
      ...prev,
      traps: { ...prev.traps, [key]: !prev.traps[key] },
    }));
  };

  const { feasibility } = result;

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="max-w-3xl space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Zero-Cost AWS &amp; Large-File (100–500 MB) Simulator
          </h1>
          <p className="text-sm text-slate-600">
            Test how 1 MB, 100 MB, or 500 MB CSV and Excel (.xlsx) uploads impact Lambda RAM, /tmp disk, Always Free
            GB-seconds, Month 7+ S3 costs, and hidden AWS billing traps.
          </p>
        </div>
        <button
          type="button"
          onClick={() => {
            setInputs(DEFAULT_INPUTS);
            setActivePreset('repo-11k');
          }}
          className="px-3.5 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 transition-colors whitespace-nowrap shrink-0 self-start lg:self-auto cursor-pointer"
        >
          Reset to $0 Default
        </button>
      </div>

      {/* Workload Presets */}
      <div className="flex flex-wrap items-center gap-2">
        <span className="text-xs font-medium text-slate-500 mr-1">Workload Presets:</span>
        {PRESETS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            onClick={() => applyPreset(preset)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              activePreset === preset.id
                ? 'bg-[#0284C7] text-white border-[#0284C7]'
                : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-50'
            }`}
          >
            {preset.label}
          </button>
        ))}
      </div>

      {/* Top Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs font-medium text-slate-500">Projected Cost (Month 1–6 Free Plan)</div>
          <div
            className={`font-mono tabular-nums text-2xl font-semibold mt-1.5 ${
              result.totalMonth1To6Usd === 0 ? 'text-emerald-700' : 'text-red-700'
            }`}
          >
            {fmtUsd(result.totalMonth1To6Usd)} / mo
          </div>
          <div className="text-xs text-slate-500 mt-1">
            {result.totalMonth1To6Usd === 0 ? 'Covered 100% at zero spend' : 'Includes active trap or overage'}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs font-medium text-slate-500">Projected Cost (Month 7+ Permanent)</div>
          <div
            className={`font-mono tabular-nums text-2xl font-semibold mt-1.5 ${
              result.totalMonth7PlusUsd === 0 ? 'text-emerald-700' : 'text-amber-700'
            }`}
          >
            {fmtUsd(result.totalMonth7PlusUsd)} / mo
          </div>
          <div className="text-xs text-slate-500 mt-1">
            {result.totalMonth7PlusUsd === 0
              ? 'Permanently $0.00/mo forever'
              : inputs.databaseMode === 'rds_free_plan'
              ? 'RDS db.t4g.micro bills after credits end'
              : 'Enable 7-day raw/ lifecycle or disable traps'}
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs font-medium text-slate-500">Free Lambda Runs Capacity</div>
          <div className="font-mono tabular-nums text-2xl font-semibold text-slate-900 mt-1.5">
            {feasibility.maxFreeRunsPerMonth.toLocaleString()} / mo
          </div>
          <div className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
            {feasibility.lambdaGbSecondsPerRun} GB-s/run · 400K GB-s cap
          </div>
        </div>

        <div className="bg-white border border-slate-200 rounded-lg p-5">
          <div className="text-xs font-medium text-slate-500">Estimated Rows &amp; Parquet Size</div>
          <div className="font-mono tabular-nums text-2xl font-semibold text-slate-900 mt-1.5">
            {feasibility.estimatedRows.toLocaleString()}
          </div>
          <div className="text-xs text-slate-500 mt-1 font-mono tabular-nums">
            {inputs.fileSizeMb} MB {inputs.fileFormat.toUpperCase()} → ~{feasibility.parquetSizeMb} MB Parquet
          </div>
        </div>
      </div>

      {/* Feasibility & Memory Diagnostic Banner */}
      <div
        className={`rounded-lg border p-4 flex flex-col md:flex-row md:items-center justify-between gap-4 ${
          feasibility.status === 'Safe'
            ? 'bg-emerald-50/60 border-emerald-200'
            : feasibility.status === 'Warning'
            ? 'bg-amber-50/70 border-amber-200'
            : 'bg-red-50/70 border-red-200'
        }`}
      >
        <div className="flex items-start gap-3">
          {feasibility.status === 'Safe' ? (
            <CheckCircle2 className="w-5 h-5 text-emerald-700 mt-0.5 shrink-0" />
          ) : feasibility.status === 'Warning' ? (
            <AlertTriangle className="w-5 h-5 text-amber-700 mt-0.5 shrink-0" />
          ) : (
            <ShieldAlert className="w-5 h-5 text-red-700 mt-0.5 shrink-0" />
          )}
          <div>
            <div className="text-sm font-semibold text-slate-900">
              {feasibility.status}: {feasibility.headline}
            </div>
            <p className="text-xs text-slate-700 mt-0.5">{feasibility.detail}</p>
          </div>
        </div>

        <div className="flex items-center gap-5 text-xs font-mono tabular-nums shrink-0 text-slate-700">
          <div>
            <div className="text-[11px] text-slate-500">Peak RAM</div>
            <div className="font-semibold">
              {feasibility.estimatedPeakRamMb.toLocaleString()} / {inputs.lambdaMemoryMb} MB
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500">/tmp Scratch</div>
            <div className="font-semibold">
              {feasibility.estimatedTmpDiskMb.toLocaleString()} / {inputs.ephemeralStorageMb} MB
            </div>
          </div>
          <div>
            <div className="text-[11px] text-slate-500">Est. Runtime</div>
            <div className="font-semibold">{feasibility.estimatedDurationSec}s / 900s</div>
          </div>
        </div>
      </div>

      {/* Main Controls + Quota Table Split */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Controls Panel */}
        <div className="xl:col-span-5 bg-white border border-slate-200 rounded-lg p-6 space-y-5">
          <h2 className="text-base font-semibold text-slate-900">Workload &amp; Architecture Parameters</h2>

          {/* File Format & Engine */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-600 block">Uploaded File Format</label>
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
                {(['csv', 'xlsx'] as FileFormat[]).map((fmt) => (
                  <button
                    key={fmt}
                    type="button"
                    onClick={() => updateField('fileFormat', fmt)}
                    className={`py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      inputs.fileFormat === fmt ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    {fmt === 'csv' ? 'CSV (.csv)' : 'Excel (.xlsx)'}
                  </button>
                ))}
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-medium text-slate-600 block">ETL Processing Engine</label>
              <div className="grid grid-cols-2 gap-1 p-1 bg-slate-100 rounded-lg">
                {(['streaming', 'naive'] as ProcessingEngine[]).map((eng) => (
                  <button
                    key={eng}
                    type="button"
                    onClick={() => updateField('processingEngine', eng)}
                    className={`py-1.5 text-xs font-medium rounded-md transition-colors cursor-pointer whitespace-nowrap ${
                      inputs.processingEngine === eng ? 'bg-white text-slate-900 shadow-xs' : 'text-slate-600'
                    }`}
                  >
                    {eng === 'streaming' ? 'Streaming' : 'Naive Pandas'}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {/* File Size Slider */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="file-size-slider" className="font-medium text-slate-700">
                Uploaded File Size
              </label>
              <span className="font-mono tabular-nums font-semibold text-slate-900">
                {inputs.fileSizeMb} MB
              </span>
            </div>
            <input
              id="file-size-slider"
              type="range"
              min={1}
              max={500}
              step={1}
              value={inputs.fileSizeMb}
              onChange={(e) => updateField('fileSizeMb', Number(e.target.value))}
              className="w-full accent-[#0284C7] cursor-pointer"
            />
            <div className="flex justify-between text-[11px] font-mono text-slate-400">
              <span>1 MB (12K rows)</span>
              <span>100 MB</span>
              <span>250 MB</span>
              <span>500 MB</span>
            </div>
          </div>

          {/* Uploads per month */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="uploads-slider" className="font-medium text-slate-700">
                Pipeline Uploads / Runs per Month
              </label>
              <span className="font-mono tabular-nums font-semibold text-slate-900">
                {inputs.uploadsPerMonth} runs/mo
              </span>
            </div>
            <input
              id="uploads-slider"
              type="range"
              min={1}
              max={200}
              step={1}
              value={inputs.uploadsPerMonth}
              onChange={(e) => updateField('uploadsPerMonth', Number(e.target.value))}
              className="w-full accent-[#0284C7] cursor-pointer"
            />
          </div>

          {/* Lambda RAM & /tmp */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="space-y-1.5">
              <label htmlFor="lambda-ram" className="text-xs font-medium text-slate-600 block">
                Lambda Memory (ARM64)
              </label>
              <select
                id="lambda-ram"
                value={inputs.lambdaMemoryMb}
                onChange={(e) =>
                  updateField('lambdaMemoryMb', Number(e.target.value) as CostSimulatorInputs['lambdaMemoryMb'])
                }
                className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-200 rounded-md text-slate-900"
              >
                <option value={512}>512 MB (Standard 12K)</option>
                <option value={1024}>1,024 MB (Medium)</option>
                <option value={2048}>2,048 MB (100 MB Files)</option>
                <option value={3008}>3,008 MB (500 MB Files)</option>
              </select>
            </div>

            <div className="space-y-1.5">
              <label htmlFor="tmp-disk" className="text-xs font-medium text-slate-600 block">
                Lambda /tmp Storage
              </label>
              <select
                id="tmp-disk"
                value={inputs.ephemeralStorageMb}
                onChange={(e) =>
                  updateField(
                    'ephemeralStorageMb',
                    Number(e.target.value) as CostSimulatorInputs['ephemeralStorageMb']
                  )
                }
                className="w-full px-3 py-2 text-xs font-mono bg-white border border-slate-200 rounded-md text-slate-900"
              >
                <option value={512}>512 MB (Default Free)</option>
                <option value={2048}>2,048 MB (100–500 MB CSV)</option>
                <option value={4096}>4,096 MB (500 MB Excel)</option>
              </select>
            </div>
          </div>

          {/* Dashboard Visits */}
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <label htmlFor="visits-slider" className="font-medium text-slate-700">
                Monthly Dashboard Views (CloudFront)
              </label>
              <span className="font-mono tabular-nums font-semibold text-slate-900">
                {inputs.monthlyVisits.toLocaleString()} visits
              </span>
            </div>
            <input
              id="visits-slider"
              type="range"
              min={100}
              max={100000}
              step={100}
              value={inputs.monthlyVisits}
              onChange={(e) => updateField('monthlyVisits', Number(e.target.value))}
              className="w-full accent-[#0284C7] cursor-pointer"
            />
          </div>

          {/* Database Mode */}
          <div className="space-y-1.5">
            <label htmlFor="db-mode" className="text-xs font-medium text-slate-600 block">
              Analytics Database Strategy
            </label>
            <select
              id="db-mode"
              value={inputs.databaseMode}
              onChange={(e) => updateField('databaseMode', e.target.value as DatabaseMode)}
              className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-md text-slate-900"
            >
              <option value="serverless">Always-Free Serverless: DuckDB / SQLite in Lambda ($0 Forever)</option>
              <option value="hybrid_postgres">Hybrid $0 Forever: AWS + Free Neon/Supabase Postgres (Power BI)</option>
              <option value="rds_free_plan">AWS Free Plan: RDS PostgreSQL db.t4g.micro (Free 6 Mo Only)</option>
            </select>
          </div>

          {/* S3 Lifecycle toggle */}
          <label className="flex items-start gap-3 pt-2 border-t border-slate-100 cursor-pointer">
            <input
              type="checkbox"
              checked={inputs.rawLifecycleEnabled}
              onChange={(e) => updateField('rawLifecycleEnabled', e.target.checked)}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-[#0284C7] focus:ring-[#0284C7]"
            />
            <span className="text-xs text-slate-700 leading-relaxed">
              <span className="font-semibold text-slate-900">Enable 7-day S3 Lifecycle Expiry on raw/</span> —
              auto-deletes processed raw CSV/Excel uploads while keeping compressed Parquet and JSON.
            </span>
          </label>
        </div>

        {/* Right Side: Service Cost Table + Surprise-Bill Traps */}
        <div className="xl:col-span-7 space-y-6">
          {/* Itemized Cost Ledger */}
          <div className="bg-white border border-slate-200 rounded-lg overflow-hidden">
            <div className="px-5 py-4 border-b border-slate-200">
              <h2 className="text-base font-semibold text-slate-900">Service-by-Service Quota &amp; Cost Ledger</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Calculated against current AWS Always Free allowances and 6-month Free Plan boundaries.
              </p>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                    <th className="py-3 px-4 font-semibold">AWS Service</th>
                    <th className="py-3 px-4 font-semibold">Projected Usage</th>
                    <th className="py-3 px-4 font-semibold">Status</th>
                    <th className="py-3 px-4 font-semibold text-right whitespace-nowrap">Mo 1–6</th>
                    <th className="py-3 px-4 font-semibold text-right whitespace-nowrap">Mo 7+</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {result.rows.map((row) => (
                    <tr key={row.service} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4">
                        <div className="font-medium text-slate-900">{row.service}</div>
                        <div className="text-[11px] text-slate-500 mt-0.5">{row.freeTierCap}</div>
                      </td>
                      <td className="py-3 px-4">
                        <div className="font-mono tabular-nums text-slate-700">{row.usageSummary}</div>
                        <div className="w-32 h-1.5 bg-slate-100 rounded-full overflow-hidden mt-1.5">
                          <div
                            className={`h-full rounded-full ${
                              row.status === 'Within Free Tier'
                                ? 'bg-emerald-600'
                                : row.status === 'Exceeds Free Tier'
                                ? 'bg-red-600'
                                : 'bg-amber-600'
                            }`}
                            style={{ width: `${Math.min(100, Math.max(2, row.utilizationPct))}%` }}
                          />
                        </div>
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <span
                          className={`font-medium ${
                            row.status === 'Within Free Tier'
                              ? 'text-emerald-700'
                              : row.status === 'Exceeds Free Tier'
                              ? 'text-red-700'
                              : 'text-amber-700'
                          }`}
                        >
                          {row.status}
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right font-mono tabular-nums font-medium text-slate-900">
                        {fmtUsd(row.month1To6Usd)}
                      </td>
                      <td
                        className={`py-3 px-4 text-right font-mono tabular-nums font-semibold ${
                          row.month7PlusUsd === 0 ? 'text-emerald-700' : 'text-amber-700'
                        }`}
                      >
                        {fmtUsd(row.month7PlusUsd)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>

          {/* Surprise-Bill Trap Simulator */}
          <div className="bg-white border border-slate-200 rounded-lg p-5 space-y-4">
            <div className="flex items-center justify-between gap-4">
              <div>
                <h2 className="text-base font-semibold text-slate-900">Surprise-Bill Trap Radar</h2>
                <p className="text-xs text-slate-500 mt-0.5">
                  Toggle common AWS misconfigurations to see why avoiding them is essential for a $0.00 bill.
                </p>
              </div>
              <span className="font-mono tabular-nums text-xs font-semibold text-slate-700 whitespace-nowrap shrink-0">
                Active Traps: {fmtUsd(result.trapTotalUsd)}/mo
              </span>
            </div>

            <div className="divide-y divide-slate-100 border border-slate-200 rounded-md">
              {TRAP_OPTIONS.map((trap) => {
                const active = inputs.traps[trap.key];
                return (
                  <label
                    key={trap.key}
                    className={`flex items-center justify-between gap-4 px-4 py-3 text-xs cursor-pointer transition-colors ${
                      active ? 'bg-red-50/50' : 'hover:bg-slate-50'
                    }`}
                  >
                    <span className="flex items-center gap-3">
                      <input
                        type="checkbox"
                        checked={active}
                        onChange={() => toggleTrap(trap.key)}
                        className="h-4 w-4 rounded border-slate-300 text-red-600 focus:ring-red-600"
                      />
                      <span className={active ? 'font-semibold text-red-900' : 'text-slate-700'}>
                        {trap.label}
                      </span>
                    </span>
                    <span className="font-mono tabular-nums text-slate-600 whitespace-nowrap shrink-0">
                      {trap.impact}
                    </span>
                  </label>
                );
              })}
            </div>

            {result.trapBreakdown.length > 0 && (
              <div className="space-y-2 pt-1">
                {result.trapBreakdown.map((t) => (
                  <div key={t.id} className="text-xs text-red-800 bg-red-50/70 border border-red-200 rounded-md p-3">
                    <span className="font-semibold">
                      {t.label} ({fmtUsd(t.monthlyUsd)}/mo):{' '}
                    </span>
                    <span>{t.reason}</span>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
