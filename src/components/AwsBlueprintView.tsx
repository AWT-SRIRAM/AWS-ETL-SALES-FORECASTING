import { useState } from 'react';
import { ArrowRight, CheckCircle2, AlertTriangle, ExternalLink } from 'lucide-react';
import { AWS_BLUEPRINT_NODES, PERMANENT_FREE_COMPARISON } from '../data/awsBlueprintData';
import type { BlueprintLens, WorkspaceView } from '../types';
import { CopyCodeBlock } from './CopyCodeBlock';

interface AwsBlueprintViewProps {
  onNavigate: (view: WorkspaceView) => void;
}

export function AwsBlueprintView({ onNavigate }: AwsBlueprintViewProps) {
  const [lens, setLens] = useState<BlueprintLens>('standard');
  const [selectedNodeId, setSelectedNodeId] = useState<string>(AWS_BLUEPRINT_NODES[2].id);

  const selectedNode =
    AWS_BLUEPRINT_NODES.find((n) => n.id === selectedNodeId) ?? AWS_BLUEPRINT_NODES[0];

  return (
    <div className="space-y-8">
      {/* Intro & Lens Switch */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="max-w-3xl space-y-1.5">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Zero-Cost AWS Serverless Architecture Blueprint
          </h1>
          <p className="text-sm text-slate-600 leading-relaxed">
            Mapped directly to your Python ETL, SQL window/cohort queries, linear-trend forecast, and static dashboard.
            Switch between your current 11K–12K row dataset and 100–500 MB CSV/Excel ingestion to inspect exact Lambda
            packaging, streaming rules, and permanent $0.00/month safeguards.
          </p>
        </div>

        <div
          className="inline-flex items-center p-1 bg-slate-100 border border-slate-200 rounded-lg self-start lg:self-auto shrink-0"
          role="group"
          aria-label="Architecture workload lens"
        >
          <button
            type="button"
            onClick={() => setLens('standard')}
            className={`px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              lens === 'standard'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Standard · 11K–12K Rows (~1 MB)
          </button>
          <button
            type="button"
            onClick={() => setLens('largeFile')}
            className={`px-3.5 py-2 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              lens === 'largeFile'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Large File · 100–500 MB CSV / Excel
          </button>
        </div>
      </div>

      {/* Permanent $0.00 Answer Strip */}
      <section className="bg-white border border-slate-200 rounded-lg p-6">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Can this run permanently live and entirely free ($0.00/month)?
            </h2>
            <p className="text-sm text-slate-600 mt-1">
              Yes — if you run SQL analytics in-process inside AWS Lambda (DuckDB / SQLite in <code className="font-mono text-xs">/tmp</code>)
              and serve the dashboard through CloudFront OAC instead of leaving a 24/7 RDS PostgreSQL server running.
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            <button
              type="button"
              onClick={() => onNavigate('calculator')}
              className="px-4 py-2 text-xs font-medium text-white bg-[#0284C7] hover:bg-sky-700 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Simulate 500 MB Cost
            </button>
            <button
              type="button"
              onClick={() => onNavigate('csv-lab')}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              Open CSV Test Lab
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-4 text-sm">
          <div>
            <div className="text-xs font-medium text-slate-500">Always Free Compute &amp; CDN (Never Expires)</div>
            <div className="font-mono tabular-nums text-base font-semibold text-slate-900 mt-1">
              1M Lambda req · 400K GB-s · 1 TB CDN
            </div>
            <p className="text-xs text-slate-600 mt-1 leading-relaxed">
              Even a heavy 500 MB file on 3 GB ARM64 Lambda for 45s uses 135 GB-s — allowing ~2,960 free runs/month permanently.
            </p>
          </div>
          <div>
            <div className="text-xs font-medium text-slate-500">S3 Storage After Month 6 (11.5K Rows)</div>
            <div className="font-mono tabular-nums text-base font-semibold text-emerald-700 mt-1">
              ~1.5 MB total = $0.00 / month
            </div>
            <p className="text-xs text-slate-600 mt-1 leading-relaxed">
              0.0015 GB × $0.023/GB = $0.000035/mo, which AWS rounds to $0.00. Add a 7-day <code className="font-mono">raw/</code> expiry rule for 500 MB uploads.
            </p>
          </div>
          <div>
            <div className="text-xs font-medium text-slate-500">What Breaks $0 After Month 6</div>
            <div className="font-mono tabular-nums text-base font-semibold text-amber-700 mt-1">
              24/7 RDS (~$15.50/mo) · NAT ($32.85/mo)
            </div>
            <p className="text-xs text-slate-600 mt-1 leading-relaxed">
              RDS <code className="font-mono">db.t4g.micro</code> is only covered by new-account Free Plan credits (6 months). Use DuckDB or free Neon/Supabase Postgres for permanent $0.
            </p>
          </div>
        </div>
      </section>

      {/* Interactive 6-Node Pipeline Diagram */}
      <section className="space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Event-Driven Serverless Pipeline Flow
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Select any stage below to inspect exact repository code mapping, free-tier quotas, and copyable configuration.
            </p>
          </div>
          <div className="hidden sm:flex items-center gap-2 text-xs text-slate-500">
            <span>Active Lens</span>
            <span aria-hidden="true">·</span>
            <span className="font-medium text-slate-800">
              {lens === 'standard' ? 'Standard 11K–12K CSV' : '100–500 MB CSV & Excel Streaming'}
            </span>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-6 gap-3">
          {AWS_BLUEPRINT_NODES.map((node, index) => {
            const isSelected = node.id === selectedNode.id;
            return (
              <div key={node.id} className="relative flex items-stretch">
                <button
                  type="button"
                  onClick={() => setSelectedNodeId(node.id)}
                  className={`w-full text-left p-4 rounded-lg border transition-all cursor-pointer flex flex-col justify-between gap-3 ${
                    isSelected
                      ? 'bg-sky-50/70 border-[#0284C7] ring-1 ring-[#0284C7]/20'
                      : 'bg-white border-slate-200 hover:border-slate-300 hover:bg-slate-50/60'
                  }`}
                >
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between gap-2 text-xs">
                      <span className="font-mono font-semibold text-slate-400">{node.step}</span>
                      {index < AWS_BLUEPRINT_NODES.length - 1 && (
                        <ArrowRight className="w-3.5 h-3.5 text-slate-300 hidden xl:block" />
                      )}
                    </div>
                    <div className="font-display text-sm font-semibold text-slate-900 leading-snug">
                      {node.title}
                    </div>
                    <div className="text-xs font-medium text-[#0284C7]">{node.service}</div>
                    <p className="text-xs text-slate-600 leading-relaxed pt-1">
                      {node.shortDesc[lens]}
                    </p>
                  </div>
                  <div className="pt-2 border-t border-slate-100 text-[11px] font-mono text-slate-600 tabular-nums">
                    {node.freeTierBadge}
                  </div>
                </button>
              </div>
            );
          })}
        </div>

        {/* Selected Node Inspector */}
        <div className="bg-white border border-slate-200 rounded-lg p-6">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <div className="lg:col-span-6 space-y-4">
              <div>
                <div className="flex items-center gap-2 text-xs text-slate-500">
                  <span className="font-mono font-medium text-slate-700">Stage {selectedNode.step}</span>
                  <span aria-hidden="true">·</span>
                  <span className="text-[#0284C7] font-medium">{selectedNode.service}</span>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono">{selectedNode.freeTierBadge}</span>
                </div>
                <h3 className="text-lg font-semibold text-slate-900 mt-1">{selectedNode.title}</h3>
              </div>

              <div className="space-y-3 text-sm">
                <div>
                  <div className="text-xs font-medium text-slate-500">Repository Mapping</div>
                  <p className="text-slate-800 mt-0.5">{selectedNode.repoMapping}</p>
                </div>

                <div>
                  <div className="text-xs font-medium text-slate-500">Permanent Zero-Cost Math</div>
                  <p className="text-slate-800 mt-0.5">{selectedNode.permanentFreeNote}</p>
                </div>

                <div>
                  <div className="text-xs font-medium text-slate-500 mb-1.5">
                    Key Implementation Rules ({lens === 'standard' ? 'Standard Mode' : 'Large-File 100–500 MB Mode'})
                  </div>
                  <ul className="space-y-1.5">
                    {selectedNode.configHighlights[lens].map((item) => (
                      <li key={item} className="flex items-start gap-2 text-xs text-slate-700 leading-relaxed">
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 mt-0.5 shrink-0" />
                        <span>{item}</span>
                      </li>
                    ))}
                  </ul>
                </div>

                <div className="p-3 rounded-md bg-amber-50/70 border border-amber-200/80 flex items-start gap-2.5">
                  <AlertTriangle className="w-4 h-4 text-amber-700 mt-0.5 shrink-0" />
                  <div className="text-xs text-amber-900 leading-relaxed">
                    <span className="font-semibold">Cost &amp; Failure Guardrail: </span>
                    {selectedNode.warningNote[lens]}
                  </div>
                </div>
              </div>
            </div>

            <div className="lg:col-span-6">
              <CopyCodeBlock
                title={selectedNode.codeTitle[lens]}
                code={selectedNode.codeSnippet[lens]}
                language={lens === 'largeFile' && selectedNode.id === 'analytics' ? 'SQL' : 'Config / Code'}
              />
            </div>
          </div>
        </div>
      </section>

      {/* Permanent $0 Forever Comparison Matrix */}
      <section className="bg-white border border-slate-200 rounded-lg overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Permanent Free-Hosting Comparison Matrix
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Compare Month 1–6 Free Plan vs. Month 7+ permanent monthly costs before provisioning resources.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigate('guide')}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[#0284C7] hover:text-sky-800 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>Open Deployment Checklist</span>
            <ExternalLink className="w-3.5 h-3.5" />
          </button>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-slate-600">
                <th className="py-3 px-4 font-semibold">Architecture Option</th>
                <th className="py-3 px-4 font-semibold">Services Used</th>
                <th className="py-3 px-4 font-semibold text-right whitespace-nowrap">Month 1–6</th>
                <th className="py-3 px-4 font-semibold text-right whitespace-nowrap">Month 7+ Forever</th>
                <th className="py-3 px-4 font-semibold">100–500 MB Ready</th>
                <th className="py-3 px-4 font-semibold">Power BI</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {PERMANENT_FREE_COMPARISON.map((row) => {
                const isPaidLater = row.month7Forever.includes('$15');
                return (
                  <tr key={row.stack} className="hover:bg-slate-50/70 transition-colors">
                    <td className="py-3.5 px-4 align-top">
                      <div className="font-semibold text-slate-900">{row.stack}</div>
                      <div className="text-slate-500 mt-0.5">{row.verdict}</div>
                    </td>
                    <td className="py-3.5 px-4 text-slate-700 align-top max-w-xs">{row.services}</td>
                    <td className="py-3.5 px-4 text-right font-mono tabular-nums font-medium text-emerald-700 whitespace-nowrap align-top">
                      {row.month1To6}
                    </td>
                    <td
                      className={`py-3.5 px-4 text-right font-mono tabular-nums font-semibold whitespace-nowrap align-top ${
                        isPaidLater ? 'text-amber-700' : 'text-emerald-700'
                      }`}
                    >
                      {row.month7Forever}
                    </td>
                    <td className="py-3.5 px-4 text-slate-700 align-top">{row.supports500Mb}</td>
                    <td className="py-3.5 px-4 text-slate-700 align-top">{row.supportsPowerBi}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
