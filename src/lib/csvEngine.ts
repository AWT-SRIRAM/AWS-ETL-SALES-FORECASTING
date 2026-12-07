import type {
  ChurnRow,
  CohortRetentionRow,
  CsvQualityMode,
  DashboardPayload,
  EtlAuditSummary,
  ForecastRow,
  RollingRevenueRow,
  TopSegmentRow,
} from '../types';

export const REQUIRED_COLUMNS = [
  'order_id',
  'customer_id',
  'order_date',
  'category',
  'product',
  'quantity',
  'unit_price',
  'region',
  'channel',
] as const;

export interface SchemaColumnSpec {
  name: (typeof REQUIRED_COLUMNS)[number];
  type: string;
  example: string;
  rules: string;
  etlHandling: string;
}

export const CSV_SCHEMA_SPECS: SchemaColumnSpec[] = [
  {
    name: 'order_id',
    type: 'String (ID)',
    example: 'ORD100001',
    rules: 'Unique per transaction; exact duplicate rows are dropped.',
    etlHandling: 'Deduplicated via full-row exact match.',
  },
  {
    name: 'customer_id',
    type: 'String (ID)',
    example: 'CUST00074',
    rules: 'Non-empty customer identifier used for cohort & churn SQL.',
    etlHandling: 'Trimmed; grouped for first-purchase cohort month.',
  },
  {
    name: 'order_date',
    type: 'Date (YYYY-MM-DD)',
    example: '2026-02-10',
    rules: 'ISO-8601 date string; full completed months yield cleanest forecast.',
    etlHandling: 'Parsed to date; derives order_month (YYYY-MM-01).',
  },
  {
    name: 'category',
    type: 'Categorical',
    example: 'Electronics',
    rules: 'Electronics, Home & Kitchen, Fashion, Beauty, Sports.',
    etlHandling: 'Trimmed + Title Case; used to compute median price.',
  },
  {
    name: 'product',
    type: 'String',
    example: 'Wireless Earbuds',
    rules: 'Product display name without unescaped commas.',
    etlHandling: 'Trimmed + Title Case normalization.',
  },
  {
    name: 'quantity',
    type: 'Integer (>= 1)',
    example: '2',
    rules: 'Positive integer units ordered.',
    etlHandling: 'Negative return-glitch values converted via abs(quantity).',
  },
  {
    name: 'unit_price',
    type: 'Float (> 0)',
    example: '1275.96',
    rules: 'Numeric price in USD, rounded to 2 decimal places.',
    etlHandling: 'Missing/blank values imputed using category median price.',
  },
  {
    name: 'region',
    type: 'Categorical',
    example: 'North',
    rules: 'South, North, East, West, Central.',
    etlHandling: 'Trimmed + Title Case (fixes "south  " -> "South").',
  },
  {
    name: 'channel',
    type: 'Categorical',
    example: 'Website',
    rules: 'Website, Mobile App, Marketplace.',
    etlHandling: 'Trimmed + Title Case normalization.',
  },
];

const CATEGORIES: Record<string, { basePrice: number; products: string[] }> = {
  Electronics: {
    basePrice: 1800,
    products: ['Wireless Earbuds', 'Smartphone Case', 'Bluetooth Speaker', 'Laptop Stand', 'USB-C Cable'],
  },
  'Home & Kitchen': {
    basePrice: 1400,
    products: ['Air Fryer', 'Coffee Maker', 'Non-stick Pan', 'Blender', 'Storage Containers'],
  },
  Fashion: {
    basePrice: 900,
    products: ['Cotton T-Shirt', 'Running Shoes', 'Denim Jacket', 'Backpack', 'Sunglasses'],
  },
  Beauty: {
    basePrice: 450,
    products: ['Face Serum', 'Sunscreen SPF50', 'Shampoo', 'Lip Balm', 'Face Wash'],
  },
  Sports: {
    basePrice: 700,
    products: ['Yoga Mat', 'Dumbbell Set', 'Water Bottle', 'Resistance Bands', 'Football'],
  },
};

const CATEGORY_KEYS = Object.keys(CATEGORIES);
const REGIONS = ['South', 'North', 'East', 'West', 'Central'];
const CHANNELS = ['Website', 'Mobile App', 'Marketplace'];

function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pad2(n: number): string {
  return String(n).padStart(2, '0');
}

function addMonths(year: number, monthIndex0: number, delta: number): { year: number; month0: number } {
  const total = year * 12 + monthIndex0 + delta;
  return { year: Math.floor(total / 12), month0: ((total % 12) + 12) % 12 };
}

function daysInMonth(year: number, month0: number): number {
  return new Date(Date.UTC(year, month0 + 1, 0)).getUTCDate();
}

function formatYmd(year: number, month0: number, day: number): string {
  return `${year}-${pad2(month0 + 1)}-${pad2(day)}`;
}

function pickWeighted(cdf: number[], rand: () => number): number {
  const r = rand();
  let lo = 0;
  let hi = cdf.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >>> 1;
    if (r <= cdf[mid]) hi = mid;
    else lo = mid + 1;
  }
  return lo;
}

export interface GenerateCsvOptions {
  rowCount: number;
  qualityMode: CsvQualityMode;
  seed?: number;
}

export function generateEcommerceCsv({ rowCount, qualityMode, seed = 42 }: GenerateCsvOptions): string {
  const rand = mulberry32(seed);
  const nMonths = 32; // Jan 2024 -> Aug 2026
  const startYear = 2024;
  const startMonth0 = 0;
  const nCustomers = Math.max(40, Math.min(1800, Math.round(rowCount * 0.155)));

  // Customer acquisition distribution (mildly front-loaded)
  const acqWeights: number[] = [];
  let acqSum = 0;
  for (let m = 0; m < nMonths; m++) {
    const w = 1.3 - (0.3 * m) / (nMonths - 1);
    acqWeights.push(w);
    acqSum += w;
  }
  const acqCdf: number[] = [];
  let acc = 0;
  for (let m = 0; m < nMonths; m++) {
    acc += acqWeights[m] / acqSum;
    acqCdf.push(acc);
  }
  acqCdf[acqCdf.length - 1] = 1;

  const customerFirstMonthIdx: number[] = [];
  const customerFirstDay: number[] = [];
  for (let c = 0; c < nCustomers; c++) {
    const mIdx = pickWeighted(acqCdf, rand);
    customerFirstMonthIdx.push(mIdx);
    customerFirstDay.push(1 + Math.floor(rand() * 26));
  }

  // Monthly demand with gentle upward trend + Nov/Dec holiday lift + Feb dip
  const demandWeights: number[] = [];
  let demSum = 0;
  for (let m = 0; m < nMonths; m++) {
    const { month0 } = addMonths(startYear, startMonth0, m);
    const monthNum = month0 + 1;
    const trend = 1.0 + (0.35 * m) / (nMonths - 1);
    const seasonality = monthNum === 11 || monthNum === 12 ? 1.35 : monthNum === 2 ? 0.85 : 1.0;
    const w = trend * seasonality;
    demandWeights.push(w);
    demSum += w;
  }
  const demandCdf: number[] = [];
  let dAcc = 0;
  for (let m = 0; m < nMonths; m++) {
    dAcc += demandWeights[m] / demSum;
    demandCdf.push(dAcc);
  }
  demandCdf[demandCdf.length - 1] = 1;

  const lines: string[] = [REQUIRED_COLUMNS.join(',')];
  const baseRows: string[] = [];

  for (let i = 1; i <= rowCount; i++) {
    const custIdx = Math.floor(rand() * nCustomers);
    const custId = `CUST${String(custIdx + 1).padStart(5, '0')}`;
    const firstM = customerFirstMonthIdx[custIdx];

    let chosenM = firstM;
    for (let attempt = 0; attempt < 6; attempt++) {
      const candidate = pickWeighted(demandCdf, rand);
      if (candidate >= firstM) {
        chosenM = candidate;
        break;
      }
    }

    const { year, month0 } = addMonths(startYear, startMonth0, chosenM);
    const maxDay = daysInMonth(year, month0);
    let day = 1 + Math.floor(rand() * Math.min(28, maxDay));
    if (chosenM === firstM && day < customerFirstDay[custIdx]) {
      day = Math.min(maxDay, customerFirstDay[custIdx]);
    }
    const orderDate = formatYmd(year, month0, day);

    const category = CATEGORY_KEYS[Math.floor(rand() * CATEGORY_KEYS.length)];
    const catMeta = CATEGORIES[category];
    const product = catMeta.products[Math.floor(rand() * catMeta.products.length)];
    let quantity = 1 + Math.floor(rand() * 5);
    let unitPriceStr = (catMeta.basePrice * (0.6 + rand() * 1.2)).toFixed(2);
    let region = REGIONS[Math.floor(rand() * REGIONS.length)];
    const channel = CHANNELS[Math.floor(rand() * CHANNELS.length)];

    if (qualityMode === 'benchmark_dirty') {
      const dirtyRoll = rand();
      if (dirtyRoll < 0.01) {
        unitPriceStr = '';
      } else if (dirtyRoll < 0.02) {
        quantity = -Math.abs(quantity);
      } else if (dirtyRoll < 0.03) {
        region = `${region.toLowerCase()}  `;
      }
    }

    const line = `ORD${100000 + i},${custId},${orderDate},${category},${product},${quantity},${unitPriceStr},${region},${channel}`;
    baseRows.push(line);
    lines.push(line);
  }

  if (qualityMode === 'benchmark_dirty' && baseRows.length >= 40) {
    const dupeCount = Math.min(40, Math.max(5, Math.round(rowCount * 0.0035)));
    for (let d = 0; d < dupeCount; d++) {
      const pick = baseRows[Math.floor(rand() * baseRows.length)];
      lines.push(pick);
    }
  }

  return lines.join('\n') + '\n';
}

function parseCsvLine(line: string): string[] {
  const result: string[] = [];
  let current = '';
  let inQuotes = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (ch === '"') {
      if (inQuotes && line[i + 1] === '"') {
        current += '"';
        i++;
      } else {
        inQuotes = !inQuotes;
      }
    } else if (ch === ',' && !inQuotes) {
      result.push(current);
      current = '';
    } else {
      current += ch;
    }
  }
  result.push(current);
  return result;
}

function toTitleCase(input: string): string {
  return input
    .trim()
    .split(/\s+/)
    .map((word) => {
      if (!word) return '';
      if (word === '&') return '&';
      return word.charAt(0).toUpperCase() + word.slice(1).toLowerCase();
    })
    .join(' ');
}

function isValidIsoDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const dt = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(dt.getTime()) && dt.toISOString().slice(0, 10) === s;
}

function median(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function monthDiff(fromMonthYmd: string, toMonthYmd: string): number {
  const [fy, fm] = fromMonthYmd.split('-').map(Number);
  const [ty, tm] = toMonthYmd.split('-').map(Number);
  return (ty - fy) * 12 + (tm - fm);
}

function nextMonthYmd(monthYmd: string): string {
  const [y, m] = monthYmd.split('-').map(Number);
  const next = addMonths(y, m - 1, 1);
  return formatYmd(next.year, next.month0, 1);
}

function solveLinearSystem3x3(A: number[][], b: number[]): number[] | null {
  const M = A.map((row, idx) => [...row, b[idx]]);
  const n = 3;
  for (let col = 0; col < n; col++) {
    let pivotRow = col;
    for (let r = col + 1; r < n; r++) {
      if (Math.abs(M[r][col]) > Math.abs(M[pivotRow][col])) pivotRow = r;
    }
    if (Math.abs(M[pivotRow][col]) < 1e-10) return null;
    [M[col], M[pivotRow]] = [M[pivotRow], M[col]];
    const pivot = M[col][col];
    for (let j = col; j <= n; j++) M[col][j] /= pivot;
    for (let r = 0; r < n; r++) {
      if (r === col) continue;
      const factor = M[r][col];
      for (let j = col; j <= n; j++) M[r][j] -= factor * M[col][j];
    }
  }
  return [M[0][3], M[1][3], M[2][3]];
}

interface CleanTransaction {
  order_id: string;
  customer_id: string;
  order_date: string;
  order_month: string;
  category: string;
  product: string;
  quantity: number;
  unit_price: number;
  revenue: number;
  region: string;
  channel: string;
}

export interface CsvEvaluationOutput {
  audit: EtlAuditSummary;
  payload: DashboardPayload | null;
}

export function evaluateCsvPipeline(csvText: string, fileName: string, fileSizeBytes: number): CsvEvaluationOutput {
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const rawLines = csvText.replace(/\r\n/g, '\n').replace(/\r/g, '\n').split('\n').filter((l) => l.trim().length > 0);

  if (rawLines.length < 2) {
    return {
      audit: {
        fileName,
        fileSizeBytes,
        rawRows: 0,
        cleanRows: 0,
        duplicatesRemoved: 0,
        missingPricesImputed: 0,
        negativeQuantitiesFixed: 0,
        textFieldsNormalized: 0,
        invalidRowsDropped: 0,
        processingMs: 0,
        schemaValid: false,
        missingColumns: [...REQUIRED_COLUMNS],
        extraColumns: [],
        previewRows: [],
      },
      payload: null,
    };
  }

  const headerCells = parseCsvLine(rawLines[0]).map((h) => h.trim().toLowerCase());
  const colIndex = new Map<string, number>();
  headerCells.forEach((h, idx) => colIndex.set(h, idx));

  const missingColumns = REQUIRED_COLUMNS.filter((c) => !colIndex.has(c));
  const extraColumns = headerCells.filter((h) => !(REQUIRED_COLUMNS as readonly string[]).includes(h));

  if (missingColumns.length > 0) {
    const tEnd = typeof performance !== 'undefined' ? performance.now() : Date.now();
    return {
      audit: {
        fileName,
        fileSizeBytes,
        rawRows: rawLines.length - 1,
        cleanRows: 0,
        duplicatesRemoved: 0,
        missingPricesImputed: 0,
        negativeQuantitiesFixed: 0,
        textFieldsNormalized: 0,
        invalidRowsDropped: rawLines.length - 1,
        processingMs: Math.max(1, Math.round(tEnd - t0)),
        schemaValid: false,
        missingColumns,
        extraColumns,
        previewRows: [],
      },
      payload: null,
    };
  }

  // Pass 1: Deduplicate exact lines, parse values, collect prices per category for median imputation
  const seenLines = new Set<string>();
  let duplicatesRemoved = 0;
  let negativeQuantitiesFixed = 0;
  let textFieldsNormalized = 0;
  let invalidRowsDropped = 0;

  interface StagedRow {
    order_id: string;
    customer_id: string;
    order_date: string;
    order_month: string;
    category: string;
    product: string;
    quantity: number;
    unit_price: number | null;
    region: string;
    channel: string;
  }

  const staged: StagedRow[] = [];
  const categoryPrices = new Map<string, number[]>();

  const idxOrder = colIndex.get('order_id')!;
  const idxCust = colIndex.get('customer_id')!;
  const idxDate = colIndex.get('order_date')!;
  const idxCat = colIndex.get('category')!;
  const idxProd = colIndex.get('product')!;
  const idxQty = colIndex.get('quantity')!;
  const idxPrice = colIndex.get('unit_price')!;
  const idxRegion = colIndex.get('region')!;
  const idxChannel = colIndex.get('channel')!;

  const rawRowCount = rawLines.length - 1;

  for (let i = 1; i < rawLines.length; i++) {
    const rawLine = rawLines[i];
    if (seenLines.has(rawLine)) {
      duplicatesRemoved++;
      continue;
    }
    seenLines.add(rawLine);

    const cells = parseCsvLine(rawLine);
    const orderId = (cells[idxOrder] ?? '').trim();
    const customerId = (cells[idxCust] ?? '').trim();
    const orderDate = (cells[idxDate] ?? '').trim();
    const rawCat = cells[idxCat] ?? '';
    const rawProd = cells[idxProd] ?? '';
    const rawRegion = cells[idxRegion] ?? '';
    const rawChannel = cells[idxChannel] ?? '';

    if (!orderId || !customerId || !isValidIsoDate(orderDate)) {
      invalidRowsDropped++;
      continue;
    }

    const qtyNum = Number.parseInt((cells[idxQty] ?? '').trim(), 10);
    if (Number.isNaN(qtyNum) || qtyNum === 0) {
      invalidRowsDropped++;
      continue;
    }
    let quantity = qtyNum;
    if (quantity < 0) {
      quantity = Math.abs(quantity);
      negativeQuantitiesFixed++;
    }

    const category = toTitleCase(rawCat);
    const product = toTitleCase(rawProd);
    const region = toTitleCase(rawRegion);
    const channel = toTitleCase(rawChannel);

    if (
      rawCat !== category ||
      rawProd !== product ||
      rawRegion !== region ||
      rawChannel !== channel
    ) {
      textFieldsNormalized++;
    }

    const priceStr = (cells[idxPrice] ?? '').trim();
    let unitPrice: number | null = null;
    if (priceStr !== '') {
      const parsedPrice = Number.parseFloat(priceStr);
      if (!Number.isNaN(parsedPrice) && parsedPrice > 0) {
        unitPrice = round2(parsedPrice);
        const list = categoryPrices.get(category) ?? [];
        list.push(unitPrice);
        categoryPrices.set(category, list);
      }
    }

    staged.push({
      order_id: orderId,
      customer_id: customerId,
      order_date: orderDate,
      order_month: `${orderDate.slice(0, 7)}-01`,
      category,
      product,
      quantity,
      unit_price: unitPrice,
      region,
      channel,
    });
  }

  // Compute medians per category
  const categoryMedian = new Map<string, number>();
  const allPrices: number[] = [];
  categoryPrices.forEach((prices, cat) => {
    categoryMedian.set(cat, round2(median(prices)));
    allPrices.push(...prices);
  });
  const globalMedian = round2(median(allPrices));

  // Pass 2: Impute missing prices & derive revenue
  let missingPricesImputed = 0;
  const cleanRows: CleanTransaction[] = [];

  for (const row of staged) {
    let unitPrice = row.unit_price;
    if (unitPrice === null) {
      unitPrice = categoryMedian.get(row.category) ?? globalMedian;
      missingPricesImputed++;
    }
    const revenue = round2(row.quantity * unitPrice);
    cleanRows.push({
      ...row,
      unit_price: unitPrice,
      revenue,
    });
  }

  if (cleanRows.length === 0) {
    const tEnd = typeof performance !== 'undefined' ? performance.now() : Date.now();
    return {
      audit: {
        fileName,
        fileSizeBytes,
        rawRows: rawRowCount,
        cleanRows: 0,
        duplicatesRemoved,
        missingPricesImputed,
        negativeQuantitiesFixed,
        textFieldsNormalized,
        invalidRowsDropped,
        processingMs: Math.max(1, Math.round(tEnd - t0)),
        schemaValid: true,
        missingColumns: [],
        extraColumns,
        previewRows: [],
      },
      payload: null,
    };
  }

  // Analytics 1: KPIs & Monthly Revenue
  let totalRevenue = 0;
  const uniqueCustomers = new Set<string>();
  const monthlyRevMap = new Map<string, number>();
  const customerFirstMonth = new Map<string, string>();
  const monthCustomers = new Map<string, Set<string>>();
  const segmentMap = new Map<
    string,
    { category: string; region: string; revenue: number; orders: number; customers: Set<string> }
  >();

  for (const r of cleanRows) {
    totalRevenue += r.revenue;
    uniqueCustomers.add(r.customer_id);
    monthlyRevMap.set(r.order_month, (monthlyRevMap.get(r.order_month) ?? 0) + r.revenue);

    const prevFirst = customerFirstMonth.get(r.customer_id);
    if (!prevFirst || r.order_month < prevFirst) {
      customerFirstMonth.set(r.customer_id, r.order_month);
    }

    let mSet = monthCustomers.get(r.order_month);
    if (!mSet) {
      mSet = new Set<string>();
      monthCustomers.set(r.order_month, mSet);
    }
    mSet.add(r.customer_id);

    const segKey = `${r.category}|||${r.region}`;
    let seg = segmentMap.get(segKey);
    if (!seg) {
      seg = { category: r.category, region: r.region, revenue: 0, orders: 0, customers: new Set<string>() };
      segmentMap.set(segKey, seg);
    }
    seg.revenue += r.revenue;
    seg.orders += 1;
    seg.customers.add(r.customer_id);
  }

  totalRevenue = round2(totalRevenue);
  const sortedMonths = Array.from(monthlyRevMap.keys()).sort();

  const rolling_revenue: RollingRevenueRow[] = sortedMonths.map((m, idx) => {
    const rev = round2(monthlyRevMap.get(m) ?? 0);
    const windowStart = Math.max(0, idx - 2);
    let wSum = 0;
    for (let j = windowStart; j <= idx; j++) {
      wSum += monthlyRevMap.get(sortedMonths[j]) ?? 0;
    }
    const rolling3 = round2(wSum / (idx - windowStart + 1));
    const mom = idx === 0 ? null : round2(rev - (monthlyRevMap.get(sortedMonths[idx - 1]) ?? 0));
    return {
      order_month: m,
      monthly_revenue: rev,
      rolling_3mo_avg_revenue: rolling3,
      mom_change: mom,
    };
  });

  // Analytics 2: Cohort Retention
  const cohortSizes = new Map<string, number>();
  customerFirstMonth.forEach((cohortMonth) => {
    cohortSizes.set(cohortMonth, (cohortSizes.get(cohortMonth) ?? 0) + 1);
  });

  const cohortActive = new Map<string, Set<string>>();
  for (const r of cleanRows) {
    const cMonth = customerFirstMonth.get(r.customer_id)!;
    const cIdx = monthDiff(cMonth, r.order_month);
    if (cIdx < 0) continue;
    const key = `${cMonth}|||${cIdx}`;
    let set = cohortActive.get(key);
    if (!set) {
      set = new Set<string>();
      cohortActive.set(key, set);
    }
    set.add(r.customer_id);
  }

  const cohort_retention: CohortRetentionRow[] = Array.from(cohortActive.entries())
    .map(([key, set]) => {
      const [cohort_month, idxStr] = key.split('|||');
      const cohort_index = Number(idxStr);
      const cohort_customers = cohortSizes.get(cohort_month) ?? 1;
      const active_customers = set.size;
      return {
        cohort_month,
        cohort_index,
        active_customers,
        cohort_customers,
        retention_pct: round1((100 * active_customers) / cohort_customers),
      };
    })
    .sort((a, b) =>
      a.cohort_month === b.cohort_month ? a.cohort_index - b.cohort_index : a.cohort_month.localeCompare(b.cohort_month)
    );

  // Analytics 3: Top Segments
  const top_segments: TopSegmentRow[] = Array.from(segmentMap.values())
    .sort((a, b) => b.revenue - a.revenue)
    .slice(0, 15)
    .map((s, idx) => ({
      category: s.category,
      region: s.region,
      segment_revenue: round2(s.revenue),
      orders: s.orders,
      customers: s.customers.size,
      pct_of_total_revenue: totalRevenue > 0 ? round2((100 * s.revenue) / totalRevenue) : 0,
      revenue_rank: idx + 1,
    }));

  // Analytics 4: Monthly Churn
  const churn: ChurnRow[] = [];
  for (let i = 1; i < sortedMonths.length; i++) {
    const prevSet = monthCustomers.get(sortedMonths[i - 1]) ?? new Set<string>();
    const currSet = monthCustomers.get(sortedMonths[i]) ?? new Set<string>();
    let retained = 0;
    prevSet.forEach((cid) => {
      if (currSet.has(cid)) retained++;
    });
    const prevCount = prevSet.size;
    const churned = Math.max(0, prevCount - retained);
    churn.push({
      order_month: sortedMonths[i],
      prev_month_customers: prevCount,
      retained_customers: retained,
      churned_customers: churned,
      churn_rate_pct: prevCount > 0 ? round1((100 * churned) / prevCount) : 0,
    });
  }

  // Forecasting: LinearRegression on [1, t, month_num] over trailing 15 months
  const trainWindow = Math.min(15, sortedMonths.length);
  const trainStart = sortedMonths.length - trainWindow;
  let beta: [number, number, number] = [0, 0, 0];

  if (trainWindow >= 3) {
    const XTX = [
      [0, 0, 0],
      [0, 0, 0],
      [0, 0, 0],
    ];
    const XTy = [0, 0, 0];
    for (let i = trainStart; i < sortedMonths.length; i++) {
      const t = i;
      const monthNum = Number(sortedMonths[i].slice(5, 7));
      const y = monthlyRevMap.get(sortedMonths[i]) ?? 0;
      const x = [1, t, monthNum];
      for (let r = 0; r < 3; r++) {
        XTy[r] += x[r] * y;
        for (let c = 0; c < 3; c++) {
          XTX[r][c] += x[r] * x[c];
        }
      }
    }
    const solved = solveLinearSystem3x3(XTX, XTy);
    if (solved) {
      beta = [solved[0], solved[1], solved[2]];
    } else {
      const avgRev =
        sortedMonths.slice(trainStart).reduce((sum, m) => sum + (monthlyRevMap.get(m) ?? 0), 0) / trainWindow;
      beta = [avgRev, 0, 0];
    }
  } else {
    const avgRev = sortedMonths.reduce((sum, m) => sum + (monthlyRevMap.get(m) ?? 0), 0) / Math.max(1, sortedMonths.length);
    beta = [avgRev, 0, 0];
  }

  const predict = (t: number, monthNum: number) => Math.max(0, round2(beta[0] + beta[1] * t + beta[2] * monthNum));

  const forecast: ForecastRow[] = sortedMonths.map((m, idx) => ({
    order_date: m,
    revenue: round2(monthlyRevMap.get(m) ?? 0),
    forecast_revenue: predict(idx, Number(m.slice(5, 7))),
    type: 'actual',
  }));

  let forecastAccuracyPct: number | null = null;
  const histWindow = forecast.slice(trainStart).filter((r) => r.revenue !== null && r.revenue > 0);
  if (histWindow.length > 0) {
    const mape =
      (histWindow.reduce((sum, r) => sum + Math.abs((r.revenue! - r.forecast_revenue) / r.revenue!), 0) /
        histWindow.length) *
      100;
    forecastAccuracyPct = round1(Math.max(0, 100 - mape));
  }

  let nextMonthForecast = null;
  if (sortedMonths.length > 0) {
    const nextDate = nextMonthYmd(sortedMonths[sortedMonths.length - 1]);
    const predictedRevenue = predict(sortedMonths.length, Number(nextDate.slice(5, 7)));
    forecast.push({
      order_date: nextDate,
      revenue: null,
      forecast_revenue: predictedRevenue,
      type: 'forecast',
    });
    nextMonthForecast = {
      month: nextDate,
      predicted_revenue: predictedRevenue,
    };
  }

  const payload: DashboardPayload = {
    kpis: {
      total_revenue: totalRevenue,
      total_orders: cleanRows.length,
      total_customers: uniqueCustomers.size,
      latest_churn_pct: churn.length > 0 ? churn[churn.length - 1].churn_rate_pct : null,
      forecast_accuracy_pct: forecastAccuracyPct,
      next_month_forecast: nextMonthForecast,
    },
    rolling_revenue,
    cohort_retention,
    top_segments,
    churn,
    forecast,
  };

  const tEnd = typeof performance !== 'undefined' ? performance.now() : Date.now();

  return {
    audit: {
      fileName,
      fileSizeBytes,
      rawRows: rawRowCount,
      cleanRows: cleanRows.length,
      duplicatesRemoved,
      missingPricesImputed,
      negativeQuantitiesFixed,
      textFieldsNormalized,
      invalidRowsDropped,
      processingMs: Math.max(1, Math.round(tEnd - t0)),
      schemaValid: true,
      missingColumns: [],
      extraColumns,
      previewRows: cleanRows.slice(0, 8).map((r) => ({
        order_id: r.order_id,
        customer_id: r.customer_id,
        order_date: r.order_date,
        category: r.category,
        product: r.product,
        quantity: r.quantity,
        unit_price: r.unit_price,
        revenue: r.revenue,
        region: r.region,
        channel: r.channel,
      })),
    },
    payload,
  };
}
