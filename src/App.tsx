import { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  Calculator,
  Check,
  ClipboardCheck,
  Copy,
  FileSpreadsheet,
  Layers,
  Menu,
  X,
} from 'lucide-react';
import { SAM_TEMPLATE_YAML } from './data/awsBlueprintData';
import { AwsBlueprintView } from './components/AwsBlueprintView';
import { CostCalculatorView } from './components/CostCalculatorView';
import { CsvTestLabView } from './components/CsvTestLabView';
import { DeployGuideView } from './components/DeployGuideView';
import { LiveDashboardView } from './components/LiveDashboardView';
import type { ActiveDatasetState, DashboardPayload, WorkspaceView } from './types';

interface NavItem {
  id: WorkspaceView;
  label: string;
  breadcrumb: string;
  icon: typeof Layers;
}

const NAV_ITEMS: NavItem[] = [
  { id: 'blueprint', label: 'AWS Blueprint', breadcrumb: 'AWS Blueprint', icon: Layers },
  { id: 'calculator', label: 'Cost & Size Calc', breadcrumb: 'Cost & Large-File Simulator', icon: Calculator },
  { id: 'csv-lab', label: 'CSV Test Lab', breadcrumb: 'CSV Generator & Live Evaluator', icon: FileSpreadsheet },
  { id: 'guide', label: 'Deploy Guide', breadcrumb: 'Zero-Cost Rollout Checklist', icon: ClipboardCheck },
  { id: 'dashboard', label: 'Live Dashboard', breadcrumb: 'Live Revenue & Forecast', icon: BarChart3 },
];

export default function App() {
  const [activeView, setActiveView] = useState<WorkspaceView>('blueprint');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [copiedSam, setCopiedSam] = useState(false);

  const [repoDataset, setRepoDataset] = useState<ActiveDatasetState | null>(null);
  const [activeDataset, setActiveDataset] = useState<ActiveDatasetState | null>(null);
  const [loadingData, setLoadingData] = useState(true);
  const [dataError, setDataError] = useState<string | null>(null);

  const fetchRepoDataset = useCallback(async () => {
    setLoadingData(true);
    setDataError(null);
    try {
      let res = await fetch('./data/dashboard_data.json');
      if (!res.ok) {
        res = await fetch('/api/dashboard-data');
      }
      if (!res.ok) {
        throw new Error(`HTTP ${res.status}: could not load data/dashboard_data.json`);
      }
      const payload = (await res.json()) as DashboardPayload;
      const state: ActiveDatasetState = {
        payload,
        sourceName: 'Repository Dataset (data/dashboard_data.json)',
        rowCount: payload.kpis.total_orders,
        isCustomEvaluation: false,
      };
      setRepoDataset(state);
      setActiveDataset((prev) => (prev?.isCustomEvaluation ? prev : state));
    } catch (err) {
      setDataError(err instanceof Error ? err.message : 'Failed to load repository analytics dataset.');
    } finally {
      setLoadingData(false);
    }
  }, []);

  useEffect(() => {
    void fetchRepoDataset();
  }, [fetchRepoDataset]);

  const handleApplyEvaluatedDataset = (
    payload: DashboardPayload,
    sourceName: string,
    rowCount: number
  ) => {
    setActiveDataset({
      payload,
      sourceName: `Evaluated CSV (${sourceName})`,
      rowCount,
      isCustomEvaluation: true,
      evaluatedAt: new Date().toLocaleTimeString(),
    });
  };

  const handleResetToRepoDefault = () => {
    if (repoDataset) {
      setActiveDataset(repoDataset);
    } else {
      void fetchRepoDataset();
    }
  };

  const handleCopySam = async () => {
    try {
      await navigator.clipboard.writeText(SAM_TEMPLATE_YAML);
      setCopiedSam(true);
      window.setTimeout(() => setCopiedSam(false), 1800);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = SAM_TEMPLATE_YAML;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      document.body.removeChild(ta);
      setCopiedSam(true);
      window.setTimeout(() => setCopiedSam(false), 1800);
    }
  };

  const currentNav = NAV_ITEMS.find((n) => n.id === activeView) ?? NAV_ITEMS[0];

  const handleSelectNav = (id: WorkspaceView) => {
    setActiveView(id);
    setMobileMenuOpen(false);
  };

  return (
    <div className="min-h-screen bg-[#F8FAFC] text-[#0F172A] flex">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:fixed lg:inset-y-0 bg-white border-r border-slate-200 z-20">
        <div className="h-14 px-5 flex items-center border-b border-slate-200">
          <span className="font-display text-sm font-bold tracking-tight text-slate-900 whitespace-nowrap shrink-0">
            Cloud Pipeline Studio
          </span>
        </div>

        <nav className="flex-1 px-3 py-4 space-y-1" aria-label="Workspace navigation">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = item.id === activeView;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleSelectNav(item.id)}
                className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  active
                    ? 'bg-sky-50 text-[#0284C7]'
                    : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                }`}
              >
                <Icon className={`w-4 h-4 shrink-0 ${active ? 'text-[#0284C7]' : 'text-slate-400'}`} />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 text-xs text-slate-500 space-y-1">
          <div className="font-medium text-slate-800">Target Architecture</div>
          <div>S3 · Lambda ARM64 · CloudFront</div>
          <div className="font-mono tabular-nums text-emerald-700 font-medium">$0.00 / mo Always Free</div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/30"
            onClick={() => setMobileMenuOpen(false)}
            aria-hidden="true"
          />
          <aside className="relative w-64 max-w-[80vw] bg-white border-r border-slate-200 flex flex-col z-50">
            <div className="h-14 px-4 flex items-center justify-between border-b border-slate-200">
              <span className="font-display text-sm font-bold text-slate-900 whitespace-nowrap">
                Cloud Pipeline Studio
              </span>
              <button
                type="button"
                onClick={() => setMobileMenuOpen(false)}
                aria-label="Close navigation menu"
                className="p-2 text-slate-500 hover:text-slate-900 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = item.id === activeView;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleSelectNav(item.id)}
                    className={`w-full flex items-center gap-3 px-3 py-2.5 text-sm font-medium rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                      active
                        ? 'bg-sky-50 text-[#0284C7]'
                        : 'text-slate-600 hover:bg-slate-50 hover:text-slate-900'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Column */}
      <div className="flex-1 lg:pl-64 flex flex-col min-w-0">
        {/* Top Bar Contract: Contextual Breadcrumb Left + 1 Primary Action Right */}
        <header className="sticky top-0 z-10 h-14 bg-white border-b border-slate-200 px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              onClick={() => setMobileMenuOpen(true)}
              aria-label="Open navigation menu"
              className="lg:hidden p-2 -ml-2 text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0 truncate">
              <span className="text-slate-400 hidden sm:inline whitespace-nowrap">E-Commerce Pipeline</span>
              <span className="text-slate-300 hidden sm:inline" aria-hidden="true">
                /
              </span>
              <span className="font-display font-semibold text-slate-900 truncate">
                {currentNav.breadcrumb}
              </span>
            </div>
          </div>

          <button
            type="button"
            onClick={handleCopySam}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 text-xs font-medium text-white bg-slate-900 hover:bg-slate-800 rounded-lg transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            {copiedSam ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-400" />
                <span>Copied SAM YAML</span>
              </>
            ) : (
              <>
                <Copy className="w-3.5 h-3.5" />
                <span>Copy SAM Template</span>
              </>
            )}
          </button>
        </header>

        {/* Main Workspace Content */}
        <main className="flex-1 p-4 sm:p-6 lg:p-8 max-w-[1360px] w-full mx-auto">
          {activeView === 'blueprint' && <AwsBlueprintView onNavigate={setActiveView} />}
          {activeView === 'calculator' && <CostCalculatorView />}
          {activeView === 'csv-lab' && (
            <CsvTestLabView
              activeDataset={activeDataset}
              onApplyEvaluatedDataset={handleApplyEvaluatedDataset}
              onResetToRepoDefault={handleResetToRepoDefault}
              onNavigate={setActiveView}
            />
          )}
          {activeView === 'guide' && <DeployGuideView />}
          {activeView === 'dashboard' && (
            <LiveDashboardView
              dataset={activeDataset}
              loading={loadingData}
              error={dataError}
              onRetry={() => void fetchRepoDataset()}
              onResetToRepoDefault={handleResetToRepoDefault}
              onNavigate={setActiveView}
            />
          )}
        </main>
      </div>
    </div>
  );
}
