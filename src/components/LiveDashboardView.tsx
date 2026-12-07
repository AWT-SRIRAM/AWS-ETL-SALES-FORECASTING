import { useMemo, useState } from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { AlertCircle, RefreshCw, RotateCcw, Search } from 'lucide-react';
import type { ActiveDatasetState, WorkspaceView } from '../types';

interface LiveDashboardViewProps {
  dataset: ActiveDatasetState | null;
  loading: boolean;
  error: string | null;
  onRetry: () => void;
  onResetToRepoDefault: () => void;
  onNavigate: (view: WorkspaceView) => void;
}

type TimeframeOption = 'all' | '12m' | '6m';

function fmtUsd(v: number | null | undefined): string {
  if (v == null) return '—';
  return '$' + Number(v).toLocaleString(undefined, { maximumFractionDigits: 0 });
}

function fmtCompactUsd(v: number): string {
  if (v >= 1_000_000) return `$${(v / 1_000_000).toFixed(1)}M`;
  if (v >= 1_000) return `$${(v / 1_000).toFixed(0)}K`;
  return `$${v}`;
}

export function LiveDashboardView({
  dataset,
  loading,
  error,
  onRetry,
  onResetToRepoDefault,
  onNavigate,
}: LiveDashboardViewProps) {
  const [timeframe, setTimeframe] = useState<TimeframeOption>('all');
  const [segmentQuery, setSegmentQuery] = useState('');
  const [regionFilter, setRegionFilter] = useState<string>('All');
  const [cohortMaxIndex, setCohortMaxIndex] = useState<number>(3);

  const payload = dataset?.payload ?? null;

  const revenueSeries = useMemo(() => {
    if (!payload) return [];
    const fcMap = new Map(payload.forecast.map((d) => [d.order_date, d.forecast_revenue]));
    const rollMap = new Map(payload.rolling_revenue.map((d) => [d.order_month, d]));
    const allMonths = Array.from(new Set([...rollMap.keys(), ...fcMap.keys()])).sort();
    const combined = allMonths.map((m) => ({
      month: m.slice(0, 7),
      actual: rollMap.get(m)?.monthly_revenue ?? null,
      rolling3m: rollMap.get(m)?.rolling_3mo_avg_revenue ?? null,
      forecast: fcMap.get(m) ?? null,
    }));
    if (timeframe === '12m') return combined.slice(-13);
    if (timeframe === '6m') return combined.slice(-7);
    return combined;
  }, [payload, timeframe]);

  const churnSeries = useMemo(() => {
    if (!payload) return [];
    const mapped = payload.churn.map((c) => ({
      month: c.order_month.slice(0, 7),
      churnRate: c.churn_rate_pct,
      churned: c.churned_customers,
      retained: c.retained_customers,
    }));
    if (timeframe === '12m') return mapped.slice(-12);
    if (timeframe === '6m') return mapped.slice(-6);
    return mapped;
  }, [payload, timeframe]);

  const availableRegions = useMemo(() => {
    if (!payload) return ['All'];
    const regions = Array.from(new Set(payload.top_segments.map((s) => s.region))).sort();
    return ['All', ...regions];
  }, [payload]);

  const filteredSegments = useMemo(() => {
    if (!payload) return [];
    const q = segmentQuery.trim().toLowerCase();
    return payload.top_segments.filter((s) => {
      const matchesRegion = regionFilter === 'All' || s.region === regionFilter;
      const matchesText =
        !q ||
        s.category.toLowerCase().includes(q) ||
        s.region.toLowerCase().includes(q);
      return matchesRegion && matchesText;
    });
  }, [payload, segmentQuery, regionFilter]);

  const cohortRows = useMemo(() => {
    if (!payload) return [];
    return payload.cohort_retention
      .filter((r) => r.cohort_index <= cohortMaxIndex)
      .slice(-16);
  }, [payload, cohortMaxIndex]);

  if (loading) {
    return (
      <div className="space-y-6">
        <div className="h-8 w-80 bg-slate-200 rounded animate-pulse" />
        <div className="grid grid-cols-2 lg:grid-cols-6 gap-4">
          {Array.from({ length: 6 }).map((_, idx) => (
            <div key={idx} className="h-24 bg-white border border-slate-200 rounded-lg p-4 animate-pulse" />
          ))}
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
          <div className="h-80 bg-white border border-slate-200 rounded-lg animate-pulse" />
          <div className="h-80 bg-white border border-slate-200 rounded-lg animate-pulse" />
        </div>
      </div>
    );
  }

  if (error || !payload) {
    return (
      <div className="bg-white border border-red-200 rounded-lg p-8 text-center max-w-xl mx-auto space-y-4">
        <AlertCircle className="w-8 h-8 text-red-600 mx-auto" />
        <div>
          <h2 className="text-base font-semibold text-slate-900">Unable to load pipeline analytics dataset</h2>
          <p className="text-xs text-slate-600 mt-1">
            {error ?? 'No dataset found. Run the Python pipeline or evaluate a CSV in the CSV Test Lab.'}
          </p>
        </div>
        <div className="flex items-center justify-center gap-3">
          <button
            type="button"
            onClick={onRetry}
            className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0284C7] hover:bg-sky-700 rounded-lg cursor-pointer"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            <span>Retry Load</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('csv-lab')}
            className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-lg hover:bg-slate-50 cursor-pointer"
          >
            Open CSV Test Lab
          </button>
        </div>
      </div>
    );
  }

  const k = payload.kpis;

  return (
    <div className="space-y-6">
      {/* Header + Timeframe Controls */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Live E-Commerce Revenue, Churn &amp; Sales Forecast
          </h1>
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
            <span>Source: {dataset?.sourceName}</span>
            <span aria-hidden="true">·</span>
            <span className="font-mono tabular-nums">{dataset?.rowCount.toLocaleString()} orders</span>
            {dataset?.isCustomEvaluation && (
              <>
                <span aria-hidden="true">·</span>
                <button
                  type="button"
                  onClick={onResetToRepoDefault}
                  className="inline-flex items-center gap-1 font-medium text-[#0284C7] hover:text-sky-800 cursor-pointer"
                >
                  <RotateCcw className="w-3 h-3" />
                  <span>Reset to Repo Default</span>
                </button>
              </>
            )}
          </div>
        </div>

        <div className="inline-flex items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-lg self-start lg:self-auto shrink-0">
          {(
            [
              { id: 'all', label: 'All Months' },
              { id: '12m', label: 'Last 12 Months' },
              { id: '6m', label: 'Last 6 Months' },
            ] as Array<{ id: TimeframeOption; label: string }>
          ).map((tf) => (
            <button
              key={tf.id}
              type="button"
              onClick={() => setTimeframe(tf.id)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                timeframe === tf.id
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tf.label}
            </button>
          ))}
        </div>
      </div>

      {/* 6 KPI Metric Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6 gap-4">
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Total Revenue</div>
          <div className="font-mono tabular-nums text-xl font-semibold text-slate-900 mt-1.5">
            {fmtUsd(k.total_revenue)}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Total Orders</div>
          <div className="font-mono tabular-nums text-xl font-semibold text-slate-900 mt-1.5">
            {k.total_orders.toLocaleString()}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Active Customers</div>
          <div className="font-mono tabular-nums text-xl font-semibold text-slate-900 mt-1.5">
            {k.total_customers.toLocaleString()}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Latest Monthly Churn</div>
          <div className="font-mono tabular-nums text-xl font-semibold text-amber-700 mt-1.5">
            {k.latest_churn_pct != null ? `${k.latest_churn_pct}%` : '—'}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">Forecast Accuracy</div>
          <div className="font-mono tabular-nums text-xl font-semibold text-emerald-700 mt-1.5">
            {k.forecast_accuracy_pct != null ? `${k.forecast_accuracy_pct}%` : '—'}
          </div>
        </div>
        <div className="bg-white border border-slate-200 rounded-lg p-4">
          <div className="text-xs text-slate-500">
            Next-Month Forecast{k.next_month_forecast ? ` (${k.next_month_forecast.month.slice(0, 7)})` : ''}
          </div>
          <div className="font-mono tabular-nums text-xl font-semibold text-[#0284C7] mt-1.5">
            {fmtUsd(k.next_month_forecast?.predicted_revenue)}
          </div>
        </div>
      </div>

      {/* Primary Charts Row */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-7 bg-white border border-slate-200 rounded-lg p-5">
          <div className="mb-4">
            <h2 className="text-base font-semibold text-slate-900">
              Monthly Revenue, 3-Month Rolling Avg &amp; Next-Month Forecast
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Window function trend + trailing 15-month OLS seasonality forecast
            </p>
          </div>
          <div className="h-72 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={revenueSeries} margin={{ top: 8, right: 16, left: 4, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis tickFormatter={fmtCompactUsd} tick={{ fontSize: 11, fill: '#64748b' }} width={62} />
                <Tooltip
                  formatter={(value: unknown) => (typeof value === 'number' ? fmtUsd(value) : '—')}
                  contentStyle={{
                    fontSize: '12px',
                    borderRadius: '8px',
                    borderColor: '#e2e8f0',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '12px' }} />
                <Line
                  type="monotone"
                  dataKey="actual"
                  name="Actual Revenue"
                  stroke="#0284C7"
                  strokeWidth={2}
                  dot={false}
                />
                <Line
                  type="monotone"
                  dataKey="rolling3m"
                  name="3M Rolling Avg"
                  stroke="#16A34A"
                  strokeWidth={2}
                  strokeDasharray="4 4"
                  dot={false}
                />
                <Line
                  type="monotone"
                  dataKey="forecast"
                  name="Forecast"
                  stroke="#D97706"
                  strokeWidth={2}
                  dot={{ r: 2 }}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="xl:col-span-5 bg-white border border-slate-200 rounded-lg p-5 flex flex-col">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 mb-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Top Segments (Category × Region)</h2>
              <p className="text-xs text-slate-500 mt-0.5">Ranked by SQL CTE revenue share</p>
            </div>
            <div className="flex items-center gap-2">
              <div className="relative">
                <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                <input
                  type="text"
                  value={segmentQuery}
                  onChange={(e) => setSegmentQuery(e.target.value)}
                  placeholder="Filter..."
                  aria-label="Filter segments"
                  className="pl-7 pr-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md w-28 focus:bg-white"
                />
              </div>
              <select
                value={regionFilter}
                onChange={(e) => setRegionFilter(e.target.value)}
                aria-label="Filter region"
                className="px-2 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md text-slate-700"
              >
                {availableRegions.map((reg) => (
                  <option key={reg} value={reg}>
                    {reg}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {filteredSegments.length === 0 ? (
            <div className="flex-1 flex flex-col items-center justify-center py-12 text-center space-y-2">
              <p className="text-xs text-slate-500">No segments match your current search/region filter.</p>
              <button
                type="button"
                onClick={() => {
                  setSegmentQuery('');
                  setRegionFilter('All');
                }}
                className="px-3 py-1.5 text-xs font-medium text-[#0284C7] hover:text-sky-800 cursor-pointer"
              >
                Clear Filters
              </button>
            </div>
          ) : (
            <div className="h-72 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={filteredSegments.slice(0, 8).map((s) => ({
                    label: `${s.category.split(' ')[0]} · ${s.region}`,
                    revenue: s.segment_revenue,
                  }))}
                  layout="vertical"
                  margin={{ top: 4, right: 16, left: 10, bottom: 4 }}
                >
                  <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" horizontal={false} />
                  <XAxis type="number" tickFormatter={fmtCompactUsd} tick={{ fontSize: 11, fill: '#64748b' }} />
                  <YAxis type="category" dataKey="label" tick={{ fontSize: 11, fill: '#334155' }} width={118} />
                  <Tooltip
                    formatter={(value: unknown) => (typeof value === 'number' ? fmtUsd(value) : '—')}
                    contentStyle={{ fontSize: '12px', borderRadius: '8px', borderColor: '#e2e8f0' }}
                  />
                  <Bar dataKey="revenue" name="Segment Revenue" fill="#0F172A" radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          )}
        </div>
      </div>

      {/* Churn & Cohort Row */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <div className="xl:col-span-5 bg-white border border-slate-200 rounded-lg p-5">
          <div className="mb-4">
            <h2 className="text-base font-semibold text-slate-900">Monthly Customer Churn Rate (%)</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Active customers from prior month who did not place an order in the following month
            </p>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <LineChart data={churnSeries} margin={{ top: 8, right: 16, left: 0, bottom: 4 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e2e8f0" />
                <XAxis dataKey="month" tick={{ fontSize: 11, fill: '#64748b' }} />
                <YAxis domain={[0, 100]} tickFormatter={(v) => `${v}%`} tick={{ fontSize: 11, fill: '#64748b' }} width={44} />
                <Tooltip
                  formatter={(value: unknown) => (typeof value === 'number' ? `${value}%` : '—')}
                  contentStyle={{ fontSize: '12px', borderRadius: '8px', borderColor: '#e2e8f0' }}
                />
                <Line
                  type="monotone"
                  dataKey="churnRate"
                  name="Churn Rate"
                  stroke="#DC2626"
                  strokeWidth={2}
                  dot={false}
                />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="xl:col-span-7 bg-white border border-slate-200 rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Cohort Retention Table (Latest Cohorts)</h2>
              <p className="text-xs text-slate-500 mt-0.5">Grouped by first purchase month (SQL CTE cohort index)</p>
            </div>
            <select
              value={cohortMaxIndex}
              onChange={(e) => setCohortMaxIndex(Number(e.target.value))}
              aria-label="Max cohort month offset"
              className="px-2.5 py-1.5 text-xs bg-slate-50 border border-slate-200 rounded-md text-slate-700"
            >
              <option value={2}>Up to M+2</option>
              <option value={3}>Up to M+3</option>
              <option value={6}>Up to M+6</option>
            </select>
          </div>
          <div className="overflow-x-auto max-h-72 overflow-y-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead className="sticky top-0 bg-slate-50 border-b border-slate-200 text-slate-600">
                <tr>
                  <th className="py-2.5 px-4 font-semibold">Cohort Month</th>
                  <th className="py-2.5 px-4 font-semibold">Offset</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Active</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Cohort Size</th>
                  <th className="py-2.5 px-4 font-semibold text-right">Retention %</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 font-mono tabular-nums">
                {cohortRows.map((r) => (
                  <tr key={`${r.cohort_month}-${r.cohort_index}`} className="hover:bg-slate-50/70">
                    <td className="py-2.5 px-4 text-slate-900">{r.cohort_month.slice(0, 7)}</td>
                    <td className="py-2.5 px-4 text-slate-600">M+{r.cohort_index}</td>
                    <td className="py-2.5 px-4 text-right text-slate-700">{r.active_customers}</td>
                    <td className="py-2.5 px-4 text-right text-slate-700">{r.cohort_customers}</td>
                    <td
                      className={`py-2.5 px-4 text-right font-semibold ${
                        r.retention_pct >= 50
                          ? 'text-emerald-700'
                          : r.retention_pct >= 25
                          ? 'text-slate-900'
                          : 'text-amber-700'
                      }`}
                    >
                      {r.retention_pct.toFixed(1)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </div>
  );
}
