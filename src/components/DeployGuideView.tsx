import { useEffect, useState } from 'react';
import { CheckCircle2, CheckSquare, RotateCcw, Square } from 'lucide-react';
import {
  AWS_CLI_SETUP_SH,
  DEPLOYMENT_CHECKLIST,
  IAM_AND_BUDGET_JSON,
  SAM_TEMPLATE_YAML,
  STREAMING_LAMBDA_HANDLER_PY,
} from '../data/awsBlueprintData';
import { CopyCodeBlock } from './CopyCodeBlock';

const STORAGE_KEY = 'aws_zero_cost_deploy_checklist_v1';

type HostingTrack = 'github-pages' | 'cloudflare-r2-aws' | 'pure-aws';
type SnippetTab = 'gh-pages' | 'cli' | 'sam' | 'lambda' | 'iam';

const GITHUB_PAGES_WORKFLOW_PREVIEW = `# Already added to your repo at: .github/workflows/deploy-free-forever.yml
# How to go live permanently for $0.00 forever (no credit card required):
#
# 1. Push this repository to GitHub (public repo = unlimited free Actions + Pages forever)
git add .
git commit -m "Enable permanent free pipeline & hosting"
git push origin main
#
# 2. In GitHub -> Repository Settings -> Pages -> Source: select "GitHub Actions"
# 3. Every push (or daily 02:00 UTC schedule) automatically:
#    - Runs python etl/etl_pipeline.py + forecasting/forecast_sales.py + sql/run_queries.py
#    - Refreshes public/data/dashboard_data.json
#    - Builds the static bundle (dist/) and deploys live to https://<user>.github.io/<repo>/`;

const HOSTING_TRACKS: Record<
  HostingTrack,
  {
    name: string;
    cost: string;
    cardRequired: string;
    bestFor: string;
    highlights: string[];
    defaultTab: SnippetTab;
  }
> = {
  'github-pages': {
    name: 'GitHub Pages + Actions (Ready in Repo)',
    cost: '$0.00 / mo Forever',
    cardRequired: 'No Credit Card Needed',
    bestFor: '100% guaranteed zero-bill permanent live hosting & daily ETL automation',
    highlights: [
      'Workflow file already created at .github/workflows/deploy-free-forever.yml',
      'Runs your exact Python ETL, forecasting & SQL queries daily or on every CSV push',
      'Static build (base: "./") includes data/dashboard_data.json & sample CSVs—no server needed',
      'Public GitHub repos include unlimited Actions minutes + free HTTPS CDN hosting forever',
    ],
    defaultTab: 'gh-pages',
  },
  'cloudflare-r2-aws': {
    name: 'Cloudflare Pages + R2 + AWS Lambda',
    cost: '$0.00 / mo Forever',
    cardRequired: '10 GB Storage + $0 Egress Forever',
    bestFor: 'Permanent $0 hosting WITH heavy 100–500 MB CSV & Excel uploads',
    highlights: [
      'Cloudflare R2 gives 10 GB Always Free object storage and $0 egress fees permanently',
      'AWS Lambda Always Free (1M req + 400K GB-s) connects to R2 via S3_ENDPOINT_URL in aws/lambda_handler.py',
      'Cloudflare Pages serves dist/ with unlimited bandwidth and instant GitHub auto-deploys',
      'Zero risk of post-Month-6 S3 storage or egress bills even with repeated 500 MB uploads',
    ],
    defaultTab: 'lambda',
  },
  'pure-aws': {
    name: '100% Pure AWS Serverless',
    cost: '$0.00 / mo Forever (at ~1.5 MB S3)',
    cardRequired: 'AWS Account + $0.01 Budget Alert',
    bestFor: 'Pure AWS resume portfolio deployment using aws/template.yaml',
    highlights: [
      'Deployable SAM stack already created at aws/template.yaml + aws/lambda_handler.py',
      'Always Free AWS Lambda (1M req + 400K GB-s) + Always Free CloudFront OAC (1 TB/mo)',
      '7-day S3 Lifecycle rule expires raw/ uploads so total storage stays ~1.5 MB ($0.00/mo)',
      'Always Free AWS Budgets $0.01 Zero-Spend alert protects your account permanently',
    ],
    defaultTab: 'sam',
  },
};

export function DeployGuideView() {
  const [completed, setCompleted] = useState<Record<string, boolean>>(() => {
    try {
      const saved = window.localStorage.getItem(STORAGE_KEY);
      return saved ? (JSON.parse(saved) as Record<string, boolean>) : {};
    } catch {
      return {};
    }
  });
  const [hostingTrack, setHostingTrack] = useState<HostingTrack>('github-pages');
  const [activeTab, setActiveTab] = useState<SnippetTab>('gh-pages');

  useEffect(() => {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(completed));
    } catch {
      // Ignore storage quota errors in private contexts
    }
  }, [completed]);

  const handleSelectTrack = (track: HostingTrack) => {
    setHostingTrack(track);
    setActiveTab(HOSTING_TRACKS[track].defaultTab);
  };

  const toggleStep = (id: string) => {
    setCompleted((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const completedCount = DEPLOYMENT_CHECKLIST.filter((s) => completed[s.id]).length;
  const pct = Math.round((completedCount / DEPLOYMENT_CHECKLIST.length) * 100);
  const trackInfo = HOSTING_TRACKS[hostingTrack];

  const activeSnippet = {
    'gh-pages': {
      title: 'Permanent Free Hosting (Zero Card): GitHub Actions + GitHub Pages',
      language: 'Bash · .github/workflows/deploy-free-forever.yml',
      code: GITHUB_PAGES_WORKFLOW_PREVIEW,
    },
    cli: {
      title: 'Zero-Cost AWS CLI Provisioning & Test Upload Script',
      language: 'Bash / AWS CLI',
      code: AWS_CLI_SETUP_SH,
    },
    sam: {
      title: 'AWS SAM Template (aws/template.yaml — Private S3 + ARM64 Lambda + CloudFront OAC)',
      language: 'YAML · aws/template.yaml',
      code: SAM_TEMPLATE_YAML,
    },
    lambda: {
      title: 'Streaming Lambda Handler (aws/lambda_handler.py — Works on AWS S3 & Cloudflare R2)',
      language: 'Python 3.12',
      code: STREAMING_LAMBDA_HANDLER_PY,
    },
    iam: {
      title: 'Least-Privilege Lambda Execution Policy (Scoped to Single Bucket)',
      language: 'JSON · IAM Policy',
      code: IAM_AND_BUDGET_JSON,
    },
  }[activeTab];

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="max-w-3xl space-y-1">
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Permanent $0.00 Forever Hosting &amp; Rollout Checklist
          </h1>
          <p className="text-sm text-slate-600">
            This repository is now pre-configured for 100% static permanent hosting—choose your preferred free-forever
            hosting path below (no credit card option included) and copy the ready-to-deploy configs.
          </p>
        </div>

        <div className="flex items-center gap-4 shrink-0">
          <div className="text-xs font-mono tabular-nums text-slate-700">
            AWS Checklist: <span className="font-semibold text-slate-900">{completedCount}/{DEPLOYMENT_CHECKLIST.length}</span> ({pct}%)
          </div>
          {completedCount > 0 && (
            <button
              type="button"
              onClick={() => setCompleted({})}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-600 bg-white border border-slate-200 rounded-md hover:bg-slate-50 cursor-pointer whitespace-nowrap shrink-0"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset</span>
            </button>
          )}
        </div>
      </div>

      {/* Permanent $0.00 Forever Hosting Selector */}
      <section className="bg-white border border-slate-200 rounded-lg p-6 space-y-5">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Choose Your Permanent Free Hosting Stack ($0.00 Forever)
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              All three options never expire after 6 or 12 months and serve this exact interactive dashboard + live CSV evaluator.
            </p>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {(Object.keys(HOSTING_TRACKS) as HostingTrack[]).map((key) => {
            const t = HOSTING_TRACKS[key];
            const active = key === hostingTrack;
            return (
              <button
                key={key}
                type="button"
                onClick={() => handleSelectTrack(key)}
                className={`text-left p-4 rounded-lg border transition-all cursor-pointer ${
                  active
                    ? 'bg-sky-50/70 border-[#0284C7] ring-1 ring-[#0284C7]/20'
                    : 'bg-white border-slate-200 hover:bg-slate-50'
                }`}
              >
                <div className="text-sm font-semibold text-slate-900">{t.name}</div>
                <div className="flex items-center gap-2 text-xs mt-1.5 font-mono tabular-nums">
                  <span className="font-semibold text-emerald-700">{t.cost}</span>
                  <span aria-hidden="true" className="text-slate-300">
                    ·
                  </span>
                  <span className="text-slate-600 font-sans">{t.cardRequired}</span>
                </div>
                <p className="text-xs text-slate-600 mt-2 leading-relaxed">{t.bestFor}</p>
              </button>
            );
          })}
        </div>

        <div className="pt-4 border-t border-slate-100 space-y-2">
          <div className="text-xs font-semibold text-slate-800">
            Why {trackInfo.name} Stays Permanently Free:
          </div>
          <ul className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
            {trackInfo.highlights.map((item) => (
              <li key={item} className="flex items-start gap-2 text-xs text-slate-700 leading-relaxed">
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 mt-0.5 shrink-0" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </div>
      </section>

      {/* Tabbed Copyable Deployment Code */}
      <section className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Ready-to-Deploy Artifacts (Saved in Repo)</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Generated directly in your repository under <code className="font-mono">.github/workflows/</code> and{' '}
              <code className="font-mono">aws/</code>.
            </p>
          </div>

          <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-slate-100 border border-slate-200 rounded-lg self-start sm:self-auto">
            {(
              [
                { id: 'gh-pages', label: 'GitHub Pages' },
                { id: 'cli', label: 'AWS CLI' },
                { id: 'sam', label: 'SAM Template' },
                { id: 'lambda', label: 'Lambda / R2' },
                { id: 'iam', label: 'IAM Policy' },
              ] as Array<{ id: SnippetTab; label: string }>
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActiveTab(tab.id)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  activeTab === tab.id
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>

        <CopyCodeBlock
          title={activeSnippet.title}
          code={activeSnippet.code}
          language={activeSnippet.language}
        />
      </section>

      {/* Progress Bar */}
      <div className="space-y-2">
        <div className="text-xs font-semibold text-slate-800">5-Stage AWS Guardrail Rollout Checklist</div>
        <div className="h-2 bg-slate-200 rounded-full overflow-hidden">
          <div
            className="h-full bg-[#0284C7] transition-all duration-200"
            style={{ width: `${pct}%` }}
          />
        </div>
      </div>

      {/* 5-Stage Persistent Checklist */}
      <div className="bg-white border border-slate-200 rounded-lg divide-y divide-slate-200">
        {DEPLOYMENT_CHECKLIST.map((step) => {
          const isDone = Boolean(completed[step.id]);
          return (
            <button
              key={step.id}
              type="button"
              onClick={() => toggleStep(step.id)}
              className={`w-full text-left p-5 flex items-start gap-4 transition-colors cursor-pointer ${
                isDone ? 'bg-slate-50/80' : 'hover:bg-slate-50/50'
              }`}
            >
              <span className="mt-0.5 text-[#0284C7] shrink-0">
                {isDone ? (
                  <CheckSquare className="w-5 h-5 text-emerald-600" />
                ) : (
                  <Square className="w-5 h-5 text-slate-400" />
                )}
              </span>
              <div className="space-y-1 min-w-0 flex-1">
                <div className="text-xs text-slate-500 font-medium">{step.phase}</div>
                <div
                  className={`text-sm font-semibold ${
                    isDone ? 'line-through text-slate-500' : 'text-slate-900'
                  }`}
                >
                  {step.title}
                </div>
                <p className="text-xs text-slate-600 leading-relaxed">{step.detail}</p>
                <div className="text-xs text-emerald-700 font-medium pt-0.5">
                  Cost Guardrail: {step.costGuardrail}
                </div>
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
}
