import type { CostSimulatorInputs } from '../types';

export interface ServiceCostRow {
  service: string;
  usageSummary: string;
  freeTierCap: string;
  utilizationPct: number;
  status: 'Within Free Tier' | 'Approaching Cap' | 'Exceeds Free Tier' | 'Free Plan Only (6 Mo)';
  month1To6Usd: number;
  month7PlusUsd: number;
}

export interface FeasibilityResult {
  status: 'Safe' | 'Warning' | 'Crash Risk';
  headline: string;
  detail: string;
  estimatedPeakRamMb: number;
  estimatedTmpDiskMb: number;
  estimatedDurationSec: number;
  lambdaGbSecondsPerRun: number;
  maxFreeRunsPerMonth: number;
  estimatedRows: number;
  parquetSizeMb: number;
}

export interface CostSimulationOutput {
  feasibility: FeasibilityResult;
  rows: ServiceCostRow[];
  trapBreakdown: Array<{ id: string; label: string; monthlyUsd: number; reason: string }>;
  totalMonth1To6Usd: number;
  totalMonth7PlusUsd: number;
  trapTotalUsd: number;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function simulateAwsCosts(inputs: CostSimulatorInputs): CostSimulationOutput {
  const {
    fileSizeMb,
    fileFormat,
    processingEngine,
    uploadsPerMonth,
    lambdaMemoryMb,
    ephemeralStorageMb,
    rawLifecycleEnabled,
    monthlyVisits,
    databaseMode,
    traps,
  } = inputs;

  // Estimate row count from file size (~82 bytes/row CSV; .xlsx compresses ~3.5x smaller per row)
  const effectiveCsvMb = fileFormat === 'xlsx' ? fileSizeMb * 3.4 : fileSizeMb;
  const estimatedRows = Math.max(1000, Math.round((effectiveCsvMb * 1024 * 1024) / 82));

  // Peak RAM estimation (MB)
  let estimatedPeakRamMb: number;
  if (processingEngine === 'naive') {
    // Naive pd.read_csv(BytesIO) uses ~5.2x raw CSV size; naive openpyxl DOM uses ~14x .xlsx size
    estimatedPeakRamMb =
      fileFormat === 'xlsx' ? Math.round(180 + fileSizeMb * 14.5) : Math.round(160 + fileSizeMb * 5.2);
  } else {
    // Streaming DuckDB (CSV) or calamine/read_only chunked (XLSX) keeps RAM bounded
    estimatedPeakRamMb =
      fileFormat === 'xlsx'
        ? Math.round(240 + Math.min(1850, fileSizeMb * 3.2))
        : Math.round(150 + Math.min(950, fileSizeMb * 1.1));
  }

  // Ephemeral /tmp disk needed (raw download + compressed Parquet + SQLite/DuckDB temp spill)
  const parquetSizeMb = round2(Math.max(0.25, effectiveCsvMb * 0.16));
  const estimatedTmpDiskMb =
    processingEngine === 'streaming'
      ? Math.round(fileSizeMb + parquetSizeMb + Math.min(800, effectiveCsvMb * 0.35))
      : Math.round(fileSizeMb * 1.5 + parquetSizeMb);

  // Duration estimate (seconds) scaled by CPU cores (Lambda scales vCPU linearly with RAM: 1769 MB = 1 vCPU)
  const vcpuFactor = Math.max(0.4, lambdaMemoryMb / 1769);
  const baseWorkSec =
    fileFormat === 'xlsx'
      ? processingEngine === 'streaming'
        ? 2.2 + fileSizeMb * 0.58
        : 4.0 + fileSizeMb * 2.4
      : processingEngine === 'streaming'
        ? 1.4 + fileSizeMb * 0.095
        : 1.8 + fileSizeMb * 0.28;
  const estimatedDurationSec = Math.max(1, Math.round(baseWorkSec / Math.min(2.2, vcpuFactor)));

  const lambdaGbSecondsPerRun = round2((lambdaMemoryMb / 1024) * estimatedDurationSec);
  const totalGbSecondsMonth = round2(lambdaGbSecondsPerRun * uploadsPerMonth);
  const maxFreeRunsPerMonth = Math.max(1, Math.floor(400_000 / Math.max(0.1, lambdaGbSecondsPerRun)));

  // Feasibility verdict
  let status: FeasibilityResult['status'] = 'Safe';
  let headline = 'Safe within AWS Lambda Always Free limits';
  let detail = `Peak RAM (~${estimatedPeakRamMb.toLocaleString()} MB) and runtime (~${estimatedDurationSec}s) fit cleanly inside ${lambdaMemoryMb} MB Lambda and ${ephemeralStorageMb} MB /tmp.`;

  if (estimatedPeakRamMb > lambdaMemoryMb * 0.9) {
    status = 'Crash Risk';
    headline = `OOM Crash Risk: needs ~${estimatedPeakRamMb.toLocaleString()} MB RAM (Lambda set to ${lambdaMemoryMb} MB)`;
    detail =
      processingEngine === 'naive'
        ? 'Switch Processing Engine to Streaming (DuckDB / Calamine) and raise Lambda RAM to 2,048–3,008 MB to eliminate OutOfMemory errors.'
        : 'Raise Lambda Memory to 3,008 MB (or pre-convert >300 MB Excel workbooks to CSV before upload).';
  } else if (estimatedTmpDiskMb > ephemeralStorageMb) {
    status = 'Crash Risk';
    headline = `/tmp Disk Overflow: needs ~${estimatedTmpDiskMb.toLocaleString()} MB scratch space`;
    detail = `Increase Lambda Ephemeral Storage (/tmp) from ${ephemeralStorageMb} MB to ${estimatedTmpDiskMb > 2048 ? '4,096' : '2,048'} MB.`;
  } else if (estimatedDurationSec > 900) {
    status = 'Crash Risk';
    headline = `Lambda 15-Minute Timeout Exceeded (~${estimatedDurationSec}s)`;
    detail = 'Convert massive Excel .xlsx files to CSV/Parquet before upload or split into smaller regional sheets.';
  } else if (estimatedDurationSec > 300 || (fileFormat === 'xlsx' && fileSizeMb >= 250)) {
    status = 'Warning';
    headline = `Heavy Excel XML workload (~${estimatedDurationSec}s runtime)`;
    detail =
      'Still fits inside Lambda 15-minute ceiling and $0 Always Free GB-seconds, but converting .xlsx -> .csv cuts processing time by ~6x.';
  }

  // 1. AWS Lambda (Always Free: 1M requests + 400,000 GB-s/mo; ARM64 price $0.0000133334/GB-s)
  const lambdaBillableGbSec = Math.max(0, totalGbSecondsMonth - 400_000);
  const extraTmpGb = Math.max(0, (ephemeralStorageMb - 512) / 1024);
  const tmpExtraCost = extraTmpGb * estimatedDurationSec * uploadsPerMonth * 0.0000000309;
  const lambdaCost = round2(lambdaBillableGbSec * 0.0000133334 + tmpExtraCost);
  const lambdaUtilPct = round2((totalGbSecondsMonth / 400_000) * 100);

  // 2. Amazon S3 Storage & Requests
  // If 7-day lifecycle is ON, average stored raw data = uploads * (7/30) * fileSizeMb; if OFF, 6 months accumulation
  const retainedRawMb = rawLifecycleEnabled
    ? fileSizeMb * Math.max(1, (uploadsPerMonth * 7) / 30)
    : fileSizeMb * uploadsPerMonth * 6;
  const totalS3StorageGb = (retainedRawMb + parquetSizeMb * Math.min(uploadsPerMonth, 12) + 0.4) / 1024;
  const s3PutRequests = uploadsPerMonth * (fileSizeMb > 16 ? Math.ceil(fileSizeMb / 16) + 2 : 3);
  const s3RawMonthlyCost = totalS3StorageGb * 0.023 + (s3PutRequests / 1000) * 0.005;
  // AWS rounds sub-half-cent monthly service totals down to $0.00
  const s3Month7Usd = s3RawMonthlyCost < 0.005 ? 0 : round2(s3RawMonthlyCost);
  const s3UtilPct = round2(Math.min(100, (totalS3StorageGb / 5) * 100));

  // 3. Amazon CloudFront (Always Free: 1 TB transfer + 10M requests/mo)
  // Each dashboard visit fetches dashboard.html (~15 KB) + dashboard_data.json (~105 KB) = ~0.12 MB
  const cfTransferGb = round2((monthlyVisits * 0.12) / 1024);
  const cfRequests = monthlyVisits * 2;
  const cfBillableGb = Math.max(0, cfTransferGb - 1024);
  const cfCost = round2(cfBillableGb * 0.085);
  const cfUtilPct = round2(Math.max((cfTransferGb / 1024) * 100, (cfRequests / 10_000_000) * 100));

  // 4. Database Layer
  let dbRow: ServiceCostRow;
  if (databaseMode === 'serverless') {
    dbRow = {
      service: 'SQL Engine (DuckDB / SQLite in Lambda)',
      usageSummary: `${estimatedRows.toLocaleString()} rows/run in /tmp`,
      freeTierCap: 'Included in Lambda Always Free',
      utilizationPct: round2(Math.min(100, (estimatedTmpDiskMb / ephemeralStorageMb) * 100)),
      status: estimatedTmpDiskMb <= ephemeralStorageMb ? 'Within Free Tier' : 'Exceeds Free Tier',
      month1To6Usd: 0,
      month7PlusUsd: 0,
    };
  } else if (databaseMode === 'hybrid_postgres') {
    const approxDbMb = Math.min(500, Math.round(parquetSizeMb * 2.5));
    const exceedsFreeExt = approxDbMb >= 480;
    dbRow = {
      service: 'External Free Postgres (Neon / Supabase)',
      usageSummary: `~${approxDbMb} MB stored (aggregated + fact)`,
      freeTierCap: '500 MB Always Free Postgres',
      utilizationPct: round2((approxDbMb / 500) * 100),
      status: exceedsFreeExt ? 'Approaching Cap' : 'Within Free Tier',
      month1To6Usd: 0,
      month7PlusUsd: 0,
    };
  } else {
    // RDS PostgreSQL db.t4g.micro Single-AZ (730 hrs * $0.016 + 20 GB gp3 * $0.115 = ~$13.98 + backups ~$1.50 = ~$15.50/mo)
    dbRow = {
      service: 'Amazon RDS PostgreSQL (db.t4g.micro)',
      usageSummary: '730 hrs/mo · 20 GB gp3 Single-AZ',
      freeTierCap: 'AWS Free Plan Credits (6 Mo Only)',
      utilizationPct: 100,
      status: 'Free Plan Only (6 Mo)',
      month1To6Usd: 0,
      month7PlusUsd: 15.5,
    };
  }

  // 5. CloudWatch Logs + AWS Budgets
  const logGb = round2(Math.max(0.01, uploadsPerMonth * 0.002));
  const cwUtilPct = round2((logGb / 5) * 100);

  const rows: ServiceCostRow[] = [
    {
      service: 'AWS Lambda (Python 3.12 ARM64)',
      usageSummary: `${uploadsPerMonth} runs · ${totalGbSecondsMonth.toLocaleString()} GB-s/mo`,
      freeTierCap: 'Always Free: 1M req + 400K GB-s',
      utilizationPct: lambdaUtilPct,
      status: lambdaCost > 0 ? 'Exceeds Free Tier' : lambdaUtilPct > 75 ? 'Approaching Cap' : 'Within Free Tier',
      month1To6Usd: lambdaCost,
      month7PlusUsd: lambdaCost,
    },
    {
      service: 'Amazon S3 (Private Bucket + Parquet)',
      usageSummary: `${totalS3StorageGb < 0.01 ? `${(totalS3StorageGb * 1024).toFixed(1)} MB` : `${totalS3StorageGb.toFixed(2)} GB`} · ${rawLifecycleEnabled ? '7d raw TTL' : 'no raw TTL'}`,
      freeTierCap: 'Free Plan (6 Mo) · $0.023/GB after',
      utilizationPct: s3UtilPct,
      status: s3Month7Usd > 0 ? 'Exceeds Free Tier' : s3UtilPct > 75 ? 'Approaching Cap' : 'Within Free Tier',
      month1To6Usd: 0,
      month7PlusUsd: s3Month7Usd,
    },
    dbRow,
    {
      service: 'Amazon CloudFront (HTTPS + OAC)',
      usageSummary: `${monthlyVisits.toLocaleString()} visits · ${cfTransferGb.toFixed(2)} GB/mo`,
      freeTierCap: 'Always Free: 1 TB + 10M req',
      utilizationPct: cfUtilPct,
      status: cfCost > 0 ? 'Exceeds Free Tier' : cfUtilPct > 75 ? 'Approaching Cap' : 'Within Free Tier',
      month1To6Usd: cfCost,
      month7PlusUsd: cfCost,
    },
    {
      service: 'CloudWatch Logs (7d) & AWS Budgets',
      usageSummary: `${logGb.toFixed(2)} GB logs · 1 Zero-Spend Budget`,
      freeTierCap: 'Always Free: 5 GB logs + 2 Budgets',
      utilizationPct: cwUtilPct,
      status: 'Within Free Tier',
      month1To6Usd: 0,
      month7PlusUsd: 0,
    },
  ];

  // Surprise-Bill Traps
  const trapBreakdown: CostSimulationOutput['trapBreakdown'] = [];
  if (traps.natGateway) {
    trapBreakdown.push({
      id: 'natGateway',
      label: 'VPC NAT Gateway (attached to Lambda)',
      monthlyUsd: 32.85,
      reason: 'Charged $0.045/hr 24/7 even with zero traffic. Keep Lambda outside a VPC unless using RDS private subnets with VPC Gateway Endpoint.',
    });
  }
  if (traps.rdsPublicIpv4) {
    trapBreakdown.push({
      id: 'rdsPublicIpv4',
      label: 'Public IPv4 Address on RDS / EC2',
      monthlyUsd: 3.65,
      reason: 'AWS charges $0.005/hr ($3.65/mo) for every in-use public IPv4 address.',
    });
  }
  if (traps.rdsMultiAz) {
    trapBreakdown.push({
      id: 'rdsMultiAz',
      label: 'RDS Multi-AZ Standby Instance',
      monthlyUsd: 15.5,
      reason: 'Doubles RDS instance & storage hours immediately—NOT eligible for zero-cost micro limits.',
    });
  }
  if (traps.unboundedLogs) {
    trapBreakdown.push({
      id: 'unboundedLogs',
      label: 'Unbounded CloudWatch Logs + Full Row Debug Printing',
      monthlyUsd: 4.2,
      reason: 'Printing 500 MB CSV rows to stdout with Never Expire retention blows past the 5 GB free log cap.',
    });
  }
  if (traps.publicS3Egress) {
    const directEgressCost = round2(Math.max(1.8, (monthlyVisits * 0.5) / 1024 * 0.09 + 1.8));
    trapBreakdown.push({
      id: 'publicS3Egress',
      label: 'Direct Public S3 Hosting (Skipping CloudFront)',
      monthlyUsd: directEgressCost,
      reason: 'Direct S3 internet egress costs $0.09/GB after Free Plan credits; CloudFront gives 1 TB/mo Always Free.',
    });
  }

  const trapTotalUsd = round2(trapBreakdown.reduce((s, t) => s + t.monthlyUsd, 0));
  const baseM1 = round2(rows.reduce((s, r) => s + r.month1To6Usd, 0));
  const baseM7 = round2(rows.reduce((s, r) => s + r.month7PlusUsd, 0));

  return {
    feasibility: {
      status,
      headline,
      detail,
      estimatedPeakRamMb,
      estimatedTmpDiskMb,
      estimatedDurationSec,
      lambdaGbSecondsPerRun,
      maxFreeRunsPerMonth,
      estimatedRows,
      parquetSizeMb,
    },
    rows,
    trapBreakdown,
    totalMonth1To6Usd: round2(baseM1 + trapTotalUsd),
    totalMonth7PlusUsd: round2(baseM7 + trapTotalUsd),
    trapTotalUsd,
  };
}
