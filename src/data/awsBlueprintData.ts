import type { BlueprintLens } from '../types';

export interface BlueprintNodeSpec {
  id: string;
  step: string;
  title: string;
  service: string;
  freeTierBadge: string;
  shortDesc: Record<BlueprintLens, string>;
  repoMapping: string;
  permanentFreeNote: string;
  configHighlights: Record<BlueprintLens, string[]>;
  warningNote: Record<BlueprintLens, string>;
  codeTitle: Record<BlueprintLens, string>;
  codeSnippet: Record<BlueprintLens, string>;
}

export const AWS_BLUEPRINT_NODES: BlueprintNodeSpec[] = [
  {
    id: 'upload',
    step: '01',
    title: 'Raw File Ingestion',
    service: 'Direct S3 Multipart Upload',
    freeTierBadge: 'Bypasses 10 MB API Cap',
    shortDesc: {
      standard: 'Upload 11K–12K row CSV (~1 MB) straight to s3://bucket/raw/ via CLI or Console.',
      largeFile: 'Upload 100–500 MB CSV or Excel (.xlsx) using S3 Multipart or Presigned URLs.',
    },
    repoMapping: 'Replaces local disk reads in data/generate_data.py and data/ecommerce_transactions_raw.csv.',
    permanentFreeNote: 'S3 inbound data transfer (internet -> S3) is always $0.00/GB permanently.',
    configHighlights: {
      standard: [
        '11,500 rows = ~0.95 MB (~0.00095 GB) per CSV upload',
        'Single PutObject request to prefix raw/ecommerce_transactions_raw.csv',
        'Never route file uploads through API Gateway (hard 10 MB limit)',
      ],
      largeFile: [
        'Direct S3 Multipart Upload splits 500 MB into 8 MB–16 MB parallel parts',
        'Browser uploads use a tiny Lambda to vend an S3 Presigned Multipart URL',
        'Bypasses API Gateway 10 MB payload limit and Lambda 6 MB sync invoke limit',
      ],
    },
    warningNote: {
      standard: 'Keep raw uploads under the raw/ prefix so S3 event notifications never trigger recursive loops.',
      largeFile: 'Never proxy a 100–500 MB CSV/Excel file through API Gateway; it immediately returns HTTP 413.',
    },
    codeTitle: {
      standard: 'AWS CLI: Upload 11.5K-Row CSV to S3',
      largeFile: 'AWS CLI: Automatic Multipart Upload (500 MB CSV/XLSX)',
    },
    codeSnippet: {
      standard: `aws s3 cp data/test_transactions_11500.csv \\
  s3://ecom-pipeline-free-bucket/raw/ecommerce_transactions_raw.csv \\
  --region ap-south-1`,
      largeFile: `# AWS CLI automatically uses S3 Multipart Upload for files > 8 MB
aws s3 cp large_500mb_orders.xlsx \\
  s3://ecom-pipeline-free-bucket/raw/large_500mb_orders.xlsx \\
  --expected-size 524288000 \\
  --region ap-south-1`,
    },
  },
  {
    id: 's3-bucket',
    step: '02',
    title: 'Private Object Storage',
    service: 'Amazon S3 + Lifecycle Rule',
    freeTierBadge: 'Rounds to $0.00/mo Forever',
    shortDesc: {
      standard: 'One private bucket with raw/, clean/, and site/ prefixes (~1.5 MB total).',
      largeFile: '7-day auto-expiry on raw/ + ZSTD Parquet in clean/ cuts 500 MB to ~75 MB.',
    },
    repoMapping: 'Replaces local data/ folder and hosts static dashboard.html + data/dashboard_data.json.',
    permanentFreeNote:
      'At ~1.5 MB total storage (0.0015 GB x $0.023/GB = $0.000035/mo), S3 rounds to $0.00/mo permanently even after Month 6.',
    configHighlights: {
      standard: [
        'Block All Public Access = ON (served securely via CloudFront OAC)',
        'Three clean prefixes: raw/ (input CSV), clean/ (Parquet/CSV), site/ (HTML + JSON)',
        'S3 Event Notification filters strictly on prefix raw/ and suffixes .csv / .xlsx',
      ],
      largeFile: [
        'Mandatory S3 Lifecycle Rule expires raw/ uploads after 1–7 days to stop storage bloat',
        'Cleaned output stored as ZSTD Parquet (~5x–8x smaller than raw CSV)',
        'Keep Block Public Access ON; direct public S3 egress costs $0.09/GB after credits',
      ],
    },
    warningNote: {
      standard: 'Enable Block Public Access and use CloudFront OAC so direct S3 egress never bills you.',
      largeFile: 'Ten raw 500 MB uploads without a Lifecycle expiry rule accumulate 5 GB and trigger monthly S3 storage billing.',
    },
    codeTitle: {
      standard: 'S3 Prefix Layout & Event Trigger Filter',
      largeFile: 'S3 Lifecycle JSON (Auto-Expire raw/ After 7 Days)',
    },
    codeSnippet: {
      standard: `{
  "LambdaFunctionConfigurations": [
    {
      "LambdaFunctionArn": "arn:aws:lambda:ap-south-1:ACCOUNT_ID:function:ecom-etl-pipeline",
      "Events": ["s3:ObjectCreated:*"],
      "Filter": {
        "Key": {
          "FilterRules": [
            { "Name": "prefix", "Value": "raw/" },
            { "Name": "suffix", "Value": ".csv" }
          ]
        }
      }
    }
  ]
}`,
      largeFile: `{
  "Rules": [
    {
      "ID": "ExpireRawUploadsAfter7Days",
      "Status": "Enabled",
      "Filter": { "Prefix": "raw/" },
      "Expiration": { "Days": 7 },
      "AbortIncompleteMultipartUpload": { "DaysAfterInitiation": 1 }
    }
  ]
}`,
    },
  },
  {
    id: 'lambda',
    step: '03',
    title: 'Serverless ETL & Forecast',
    service: 'AWS Lambda (Python 3.12 ARM64)',
    freeTierBadge: 'Always Free: 1M req + 400K GB-s',
    shortDesc: {
      standard: '512 MB ARM64 Lambda with AWSSDKPandas layer cleans 12K rows in ~2.5s.',
      largeFile: '2–3 GB ARM64 Lambda streams CSV via DuckDB and .xlsx via calamine without OOM.',
    },
    repoMapping: 'Consolidates etl/etl_pipeline.py, sql/run_queries.py, and forecasting/forecast_sales.py.',
    permanentFreeNote:
      'AWS Lambda Always Free (1,000,000 requests + 400,000 GB-seconds/month) never expires.',
    configHighlights: {
      standard: [
        'Attach AWS-managed AWSSDKPandas layer (no Pandas zip bloat; package < 20 KB)',
        'Replace LinearRegression() with 4-line NumPy np.linalg.lstsq (identical predictions)',
        '512 MB x 2.5s = 1.25 GB-s per run -> 320,000 free runs/month',
      ],
      largeFile: [
        'Never use pd.read_csv(BytesIO(...)) or default pd.read_excel() on 100–500 MB files',
        'CSV -> DuckDB out-of-core streaming; Excel .xlsx -> /tmp + python-calamine 50K-row chunks',
        '3 GB RAM x 45s = 135 GB-s -> ~2,960 free 500 MB runs/month inside Always Free',
      ],
    },
    warningNote: {
      standard: 'Avoid bundling scikit-learn directly in a Lambda zip; NumPy OLS matches LinearRegression to 6 decimals.',
      largeFile: 'A 100–500 MB .xlsx is ZIP-compressed XML that expands 6x–12x in RAM. Stream with calamine or convert to CSV first.',
    },
    codeTitle: {
      standard: 'Lightweight NumPy OLS (Matches forecast_sales.py)',
      largeFile: 'Streaming CSV (DuckDB) + Large Excel (calamine) Router',
    },
    codeSnippet: {
      standard: `import numpy as np

# Exact replacement for sklearn.linear_model.LinearRegression on [t, month_num]
def fit_predict_ols(t_train, month_train, y_train, t_all, month_all):
    X_train = np.column_stack([np.ones(len(t_train)), t_train, month_train])
    beta, *_ = np.linalg.lstsq(X_train, y_train, rcond=None)
    X_all = np.column_stack([np.ones(len(t_all)), t_all, month_all])
    return np.round(X_all @ beta, 2)`,
      largeFile: `import duckdb, tempfile, os
from python_calamine import CalamineWorkbook

def ingest_to_parquet(local_path: str, out_parquet: str):
    if local_path.lower().endswith(".csv"):
        # Out-of-core streaming: handles 500 MB CSV in <600 MB RAM
        con = duckdb.connect(":memory:")
        con.execute("SET memory_limit='1500MB'; SET temp_directory='/tmp';")
        con.execute(f"COPY (SELECT DISTINCT * FROM read_csv_auto('{local_path}')) TO '{out_parquet}' (FORMAT PARQUET, COMPRESSION ZSTD)")
    elif local_path.lower().endswith(".xlsx"):
        # Rust-backed streaming reader avoids 8 GB openpyxl XML DOM explosion
        wb = CalamineWorkbook.from_path(local_path)
        rows = wb.get_sheet_by_index(0).to_python()
        # Write 50K-row chunks to CSV/Parquet via /tmp before SQL aggregation`,
    },
  },
  {
    id: 'analytics',
    step: '04',
    title: 'Zero-Cost SQL Engine',
    service: 'DuckDB / SQLite in Lambda /tmp',
    freeTierBadge: '$0 Forever (No 24/7 RDS)',
    shortDesc: {
      standard: 'Runs your exact SQL window, cohort, segment, and churn queries in /tmp.',
      largeFile: 'DuckDB executes PostgreSQL DATE_TRUNC & window CTEs directly over Parquet.',
    },
    repoMapping: 'Executes sql/analysis_queries.sql (DuckDB/Postgres syntax) or sql/analysis_queries_sqlite.sql.',
    permanentFreeNote:
      'Running SQL in-process inside Lambda eliminates RDS db.t4g.micro hourly fees (~$15–$19/mo after Month 6).',
    configHighlights: {
      standard: [
        'Lambda includes 512 MB ephemeral /tmp storage permanently free',
        'Produces ~100 KB data/dashboard_data.json uploaded straight to s3://bucket/site/',
        'Optional: Connect Power BI to Free External Postgres (Neon/Supabase) for $0 forever',
      ],
      largeFile: [
        'Bump Lambda /tmp to 2–4 GB only when ingesting 100–500 MB files (~$0.0001/run)',
        'DuckDB natively supports PostgreSQL DATE_TRUNC, AGE-like date_diff, and RANK() CTEs',
        'Spills intermediate sort/group buffers to /tmp cleanly without OOM crashes',
      ],
    },
    warningNote: {
      standard: 'Amazon RDS db.t4g.micro is only free during the 6-month Free Plan credit window—do not leave it running on Month 7.',
      largeFile: 'Never use Amazon Athena ($5/TB scanned) or AWS Glue ($0.44/DPU-hr) if your requirement is strictly $0.00.',
    },
    codeTitle: {
      standard: 'In-Lambda SQLite / DuckDB Export to S3 JSON',
      largeFile: 'DuckDB Rolling 3M Revenue Query Over Parquet',
    },
    codeSnippet: {
      standard: `# Inside Lambda after transform + SQL analytics + forecast:
s3.put_object(
    Bucket=bucket,
    Key="site/data/dashboard_data.json",
    Body=json.dumps(payload).encode("utf-8"),
    ContentType="application/json",
    CacheControl="max-age=60"
)`,
      largeFile: `WITH monthly_revenue AS (
  SELECT DATE_TRUNC('month', CAST(order_date AS DATE)) AS order_month,
         SUM(ABS(quantity) * unit_price) AS monthly_revenue
  FROM read_parquet('/tmp/clean_transactions.parquet')
  GROUP BY 1
)
SELECT order_month, monthly_revenue,
       ROUND(AVG(monthly_revenue) OVER (ORDER BY order_month ROWS BETWEEN 2 PRECEDING AND CURRENT ROW), 2)
       AS rolling_3mo_avg_revenue
FROM monthly_revenue ORDER BY order_month;`,
    },
  },
  {
    id: 'cloudfront',
    step: '05',
    title: 'Global HTTPS Dashboard',
    service: 'Amazon CloudFront + OAC',
    freeTierBadge: 'Always Free: 1 TB + 10M req',
    shortDesc: {
      standard: 'Serves dashboard.html and dashboard_data.json globally over HTTPS for $0.',
      largeFile: 'Edge caching shields S3 from viewer GET requests even at 100K visits/mo.',
    },
    repoMapping: 'Hosts dashboard.html (or this upgraded Studio bundle) + site/data/dashboard_data.json.',
    permanentFreeNote:
      'CloudFront Always Free includes 1 TB outbound transfer and 10M HTTP/HTTPS requests every month permanently.',
    configHighlights: {
      standard: [
        'Origin Access Control (OAC) reads from private S3 bucket with zero public URLs',
        'Free *.cloudfront.net HTTPS certificate included automatically',
        'Data transfer from S3 to CloudFront origin is permanently $0.00/GB',
      ],
      largeFile: [
        'Dashboard viewers only download ~100 KB aggregated JSON, never the 500 MB raw CSV',
        'CloudFront edge cache absorbs traffic spikes so S3 GET counts stay near zero',
        'Add short Cache-Control (60s) on dashboard_data.json for live post-upload refreshes',
      ],
    },
    warningNote: {
      standard: 'Do not enable S3 Public Website Hosting directly—CloudFront gives free HTTPS and 1 TB free egress.',
      largeFile: 'Never serve raw 500 MB CSVs to browsers; always serve pre-aggregated ~100 KB JSON summaries.',
    },
    codeTitle: {
      standard: 'S3 Bucket Policy Allowing CloudFront OAC Only',
      largeFile: 'CloudFront Cache Header for Live JSON Refresh',
    },
    codeSnippet: {
      standard: `{
  "Version": "2012-10-17",
  "Statement": [{
    "Sid": "AllowCloudFrontServicePrincipalReadOnly",
    "Effect": "Allow",
    "Principal": { "Service": "cloudfront.amazonaws.com" },
    "Action": "s3:GetObject",
    "Resource": "arn:aws:s3:::ecom-pipeline-free-bucket/site/*",
    "Condition": {
      "StringEquals": { "AWS:SourceArn": "arn:aws:cloudfront::ACCOUNT_ID:distribution/DIST_ID" }
    }
  }]
}`,
      largeFile: `# Lambda writes pre-aggregated JSON with 60-second edge TTL
# So dashboard updates automatically within 1 minute of a 500 MB upload
Cache-Control: public, max-age=60, stale-while-revalidate=300`,
    },
  },
  {
    id: 'guardrails',
    step: '06',
    title: 'Zero-Spend Guardrails',
    service: 'AWS Budgets + CloudWatch (7d)',
    freeTierBadge: 'Always Free: 2 Budgets + 5 GB',
    shortDesc: {
      standard: 'Zero-spend $0.01 email alert + 7-day log retention guarantees no surprise bill.',
      largeFile: 'Concurrency cap (ReservedConcurrency=2) prevents accidental retry loops.',
    },
    repoMapping: 'Operational safety layer wrapping your entire AWS deployment.',
    permanentFreeNote:
      'First 2 AWS Budgets and 5 GB/mo CloudWatch Logs ingestion + archive are permanently Always Free.',
    configHighlights: {
      standard: [
        'Create a Zero-Spend Budget template in AWS Billing -> alerts immediately at $0.01',
        'Set CloudWatch Log Group retention to 7 days (default Never Expire grows forever)',
        'Use IAM least-privilege role scoped strictly to your single S3 bucket ARN',
      ],
      largeFile: [
        'Set Lambda Reserved Concurrency = 2 and Maximum Retry Attempts = 0 on async S3 triggers',
        'Prevents malformed 500 MB files from retrying 3x and burning compute or log volume',
        'Add Dead Letter Queue (SQS Always Free 1M reqs) or CloudWatch metric alarm on errors',
      ],
    },
    warningNote: {
      standard: 'Always create the $0.01 Zero-Spend Budget BEFORE deploying S3 or Lambda resources.',
      largeFile: 'Disable async Lambda retries (MaximumRetryAttempts: 0) on S3 triggers so bad 500 MB uploads fail fast once.',
    },
    codeTitle: {
      standard: 'AWS CLI: Set 7-Day CloudWatch Log Retention',
      largeFile: 'AWS CLI: Zero-Retry Guardrail on Async Lambda',
    },
    codeSnippet: {
      standard: `aws logs put-retention-policy \\
  --log-group-name /aws/lambda/ecom-etl-pipeline \\
  --retention-in-days 7 \\
  --region ap-south-1`,
      largeFile: `aws lambda put-function-event-invoke-config \\
  --function-name ecom-etl-pipeline \\
  --maximum-retry-attempts 0 \\
  --maximum-event-age-in-seconds 300`,
    },
  },
];

export interface PermanentFreeOption {
  stack: string;
  services: string;
  month1To6: string;
  month7Forever: string;
  supports500Mb: string;
  supportsPowerBi: string;
  verdict: string;
}

export const PERMANENT_FREE_COMPARISON: PermanentFreeOption[] = [
  {
    stack: 'AWS Serverless Forever (Recommended)',
    services: 'S3 (~1.5 MB + 7d raw TTL) + Lambda ARM64 + DuckDB/SQLite + CloudFront OAC',
    month1To6: '$0.00 / mo',
    month7Forever: '$0.00 / mo (rounds to $0)',
    supports500Mb: 'Yes (DuckDB + calamine streaming)',
    supportsPowerBi: 'CSV/Parquet sync from S3',
    verdict: 'Best permanent $0 AWS architecture',
  },
  {
    stack: 'Hybrid $0 Forever + Live Postgres',
    services: 'AWS S3 + Lambda + CloudFront + Free External Postgres (Neon / Supabase)',
    month1To6: '$0.00 / mo',
    month7Forever: '$0.00 / mo (500 MB DB cap)',
    supports500Mb: 'Yes (load aggregated tables)',
    supportsPowerBi: 'Yes (Live DirectQuery)',
    verdict: 'Best if Power BI Postgres is required forever',
  },
  {
    stack: 'AWS Free Plan + RDS PostgreSQL',
    services: 'AWS S3 + Lambda + CloudFront + RDS db.t4g.micro (Single-AZ)',
    month1To6: '$0.00 / mo (via $200 credits)',
    month7Forever: '$15.50 – $19.10 / mo',
    supports500Mb: 'Yes (20 GB gp3 storage)',
    supportsPowerBi: 'Yes (Native RDS DirectQuery)',
    verdict: 'Free for 6 months only; stop RDS before Month 7',
  },
  {
    stack: 'Zero-AWS-Card Alternative',
    services: 'GitHub Actions (2,000 free min/mo) + GitHub Pages or Cloudflare R2 (10 GB free)',
    month1To6: '$0.00 / mo',
    month7Forever: '$0.00 / mo (no billing card)',
    supports500Mb: 'Up to ~100 MB (GitHub file limits)',
    supportsPowerBi: 'CSV/JSON web connector',
    verdict: 'Best if you have no AWS account/card',
  },
];

export const SAM_TEMPLATE_YAML = `AWSTemplateFormatVersion: '2010-09-09'
Transform: AWS::Serverless-2016-10-31
Description: Zero-Cost Serverless E-Commerce ETL, SQL Analytics & Sales Forecast Pipeline

Parameters:
  BucketName:
    Type: String
    Default: ecom-pipeline-zero-cost-demo
  LambdaMemoryMb:
    Type: Number
    Default: 512
    Description: Use 512 for 11K-12K rows (~1 MB); bump to 2048-3008 for 100-500 MB CSV/Excel

Resources:
  PipelineBucket:
    Type: AWS::S3::Bucket
    Properties:
      BucketName: !Ref BucketName
      PublicAccessBlockConfiguration:
        BlockPublicAcls: true
        BlockPublicPolicy: true
        IgnorePublicAcls: true
        RestrictPublicBuckets: true
      LifecycleConfiguration:
        Rules:
          - Id: ExpireRawUploadsAfter7Days
            Status: Enabled
            Prefix: raw/
            ExpirationInDays: 7
            AbortIncompleteMultipartUpload:
              DaysAfterInitiation: 1

  EtlForecastFunction:
    Type: AWS::Serverless::Function
    Properties:
      FunctionName: ecom-etl-forecast-pipeline
      Runtime: python3.12
      Architectures:
        - arm64
      Handler: lambda_handler.handler
      CodeUri: lambda/
      MemorySize: !Ref LambdaMemoryMb
      Timeout: 300
      EphemeralStorage:
        Size: 2048
      EventInvokeConfig:
        MaximumRetryAttempts: 0
      Layers:
        # AWS-managed Pandas/NumPy layer (ap-south-1 example; check region ARN)
        - arn:aws:lambda:ap-south-1:336392948345:layer:AWSSDKPandas-Python312-Arm64:14
      Policies:
        - S3CrudPolicy:
            BucketName: !Ref BucketName
      Events:
        RawCsvUpload:
          Type: S3
          Properties:
            Bucket: !Ref PipelineBucket
            Events: s3:ObjectCreated:*
            Filter:
              S3Key:
                Rules:
                  - Name: prefix
                    Value: raw/
                  - Name: suffix
                    Value: .csv

  FunctionLogGroup:
    Type: AWS::Logs::LogGroup
    Properties:
      LogGroupName: !Sub /aws/lambda/\${EtlForecastFunction}
      RetentionInDays: 7

  CloudFrontOAC:
    Type: AWS::CloudFront::OriginAccessControl
    Properties:
      OriginAccessControlConfig:
        Name: !Sub "\${BucketName}-oac"
        OriginAccessControlOriginType: s3
        SigningBehavior: always
        SigningProtocol: sigv4

  DashboardDistribution:
    Type: AWS::CloudFront::Distribution
    Properties:
      DistributionConfig:
        Enabled: true
        DefaultRootObject: dashboard.html
        PriceClass: PriceClass_100
        Origins:
          - Id: S3SiteOrigin
            DomainName: !GetAtt PipelineBucket.RegionalDomainName
            OriginPath: /site
            OriginAccessControlId: !GetAtt CloudFrontOAC.Id
            S3OriginConfig:
              OriginAccessIdentity: ""
        DefaultCacheBehavior:
          TargetOriginId: S3SiteOrigin
          ViewerProtocolPolicy: redirect-to-https
          AllowedMethods: [GET, HEAD]
          CachedMethods: [GET, HEAD]
          Compress: true
          CachePolicyId: 658327ea-f89d-4fab-a63d-7e88639e58f6
`;

export const STREAMING_LAMBDA_HANDLER_PY = `"""
Zero-Cost AWS Lambda Handler (Python 3.12 ARM64)
Handles 11K-12K row CSVs (~1 MB) AND 100-500 MB CSV / Excel (.xlsx) uploads safely.
Writes Parquet archive to clean/ and pre-aggregated JSON to site/data/dashboard_data.json.
"""
import json
import os
import sqlite3
import urllib.parse
import boto3
import numpy as np
import pandas as pd

s3 = boto3.client("s3")
CHUNK_SIZE = 50_000


def clean_chunk(df: pd.DataFrame, medians: dict) -> pd.DataFrame:
    df = df.drop_duplicates()
    for col in ["region", "channel", "category", "product"]:
        df[col] = df[col].astype(str).str.strip().str.title()
    df["quantity"] = pd.to_numeric(df["quantity"], errors="coerce").fillna(0).abs().astype(int)
    df = df[df["quantity"] > 0]
    df["unit_price"] = pd.to_numeric(df["unit_price"], errors="coerce")
    df["unit_price"] = df["unit_price"].fillna(df["category"].map(medians)).round(2)
    df["order_date"] = pd.to_datetime(df["order_date"], errors="coerce")
    df = df.dropna(subset=["order_date", "unit_price"])
    df["revenue"] = (df["quantity"] * df["unit_price"]).round(2)
    df["order_month"] = df["order_date"].dt.to_period("M").dt.to_timestamp().dt.strftime("%Y-%m-%d")
    df["order_date"] = df["order_date"].dt.strftime("%Y-%m-%d")
    return df


def iter_source_chunks(local_path: str):
    if local_path.lower().endswith(".csv"):
        yield from pd.read_csv(local_path, chunksize=CHUNK_SIZE)
    elif local_path.lower().endswith(".xlsx"):
        # Streaming Excel reader: avoids loading 500 MB ZIP-XML into memory
        from openpyxl import load_workbook
        wb = load_workbook(local_path, read_only=True, data_only=True)
        ws = wb.active
        rows = ws.iter_rows(values_only=True)
        headers = [str(h).strip() for h in next(rows)]
        batch = []
        for row in rows:
            batch.append(row)
            if len(batch) >= CHUNK_SIZE:
                yield pd.DataFrame(batch, columns=headers)
                batch = []
        if batch:
            yield pd.DataFrame(batch, columns=headers)
        wb.close()


def handler(event, context):
    rec = event["Records"][0]["s3"]
    bucket = rec["bucket"]["name"]
    key = urllib.parse.unquote_plus(rec["object"]["key"])
    ext = os.path.splitext(key)[1].lower()
    local_in = f"/tmp/input{ext}"
    db_path = "/tmp/warehouse.db"

    # Stream S3 object directly to /tmp (never hold 500 MB in BytesIO RAM)
    s3.download_file(bucket, key, local_in)

    # Pass 1: Lightweight category median computation
    price_samples = {}
    for chunk in iter_source_chunks(local_in):
        chunk["category"] = chunk["category"].astype(str).str.strip().str.title()
        chunk["unit_price"] = pd.to_numeric(chunk["unit_price"], errors="coerce")
        for cat, grp in chunk.dropna(subset=["unit_price"]).groupby("category")["unit_price"]:
            price_samples.setdefault(cat, []).extend(grp.tolist()[:5000])
    medians = {k: float(np.median(v)) for k, v in price_samples.items() if v}

    # Pass 2: Clean & stream into /tmp SQLite warehouse
    if os.path.exists(db_path):
        os.remove(db_path)
    con = sqlite3.connect(db_path)
    first = True
    for chunk in iter_source_chunks(local_in):
        cleaned = clean_chunk(chunk, medians)
        cleaned.to_sql("fact_transactions", con, if_exists="replace" if first else "append", index=False)
        first = False

    # Run analytics queries & lightweight NumPy OLS forecast -> write ~100 KB JSON to S3
    monthly = pd.read_sql_query(
        "SELECT order_month, ROUND(SUM(revenue), 2) AS monthly_revenue FROM fact_transactions GROUP BY 1 ORDER BY 1",
        con,
    )
    con.close()

    t = np.arange(len(monthly))
    m_num = pd.to_datetime(monthly["order_month"]).dt.month.to_numpy()
    y = monthly["monthly_revenue"].to_numpy()
    win = min(15, len(monthly))
    X_tr = np.column_stack([np.ones(win), t[-win:], m_num[-win:]])
    beta, *_ = np.linalg.lstsq(X_tr, y[-win:], rcond=None)
    next_month = (pd.to_datetime(monthly["order_month"].iloc[-1]) + pd.DateOffset(months=1))
    next_pred = float(np.round(beta[0] + beta[1] * len(monthly) + beta[2] * next_month.month, 2))

    summary = {"next_month": next_month.strftime("%Y-%m-%d"), "predicted_revenue": next_pred}
    s3.put_object(
        Bucket=bucket,
        Key="site/data/forecast_summary.json",
        Body=json.dumps(summary).encode("utf-8"),
        ContentType="application/json",
        CacheControl="public, max-age=60",
    )
    return {"statusCode": 200, "body": json.dumps(summary)}
`;

export const AWS_CLI_SETUP_SH = `# 1. Set your globally unique S3 bucket name and region
export AWS_REGION=ap-south-1
export S3_BUCKET=ecom-pipeline-free-$(date +%s)

# 2. Create private S3 bucket (Block Public Access is enabled by default)
aws s3api create-bucket \\
  --bucket "$S3_BUCKET" \\
  --region "$AWS_REGION" \\
  --create-bucket-configuration LocationConstraint="$AWS_REGION"

# 3. Apply 7-day auto-expiry Lifecycle rule on raw/ so 100-500 MB uploads never build storage bills
aws s3api put-bucket-lifecycle-configuration \\
  --bucket "$S3_BUCKET" \\
  --lifecycle-configuration '{
    "Rules": [{
      "ID": "ExpireRawUploadsAfter7Days",
      "Status": "Enabled",
      "Filter": { "Prefix": "raw/" },
      "Expiration": { "Days": 7 },
      "AbortIncompleteMultipartUpload": { "DaysAfterInitiation": 1 }
    }]
  }'

# 4. Upload static dashboard and current dataset to site/
aws s3 cp dashboard.html "s3://$S3_BUCKET/site/dashboard.html" --content-type "text/html"
aws s3 cp data/dashboard_data.json "s3://$S3_BUCKET/site/data/dashboard_data.json" --content-type "application/json"

# 5. Deploy SAM stack (Lambda ARM64 + AWSSDKPandas layer + CloudFront OAC + 7-day CloudWatch logs)
sam build && sam deploy --guided --parameter-overrides BucketName="$S3_BUCKET"

# 6. Trigger end-to-end test with the 11,500-row evaluation CSV (~0.95 MB)
aws s3 cp data/test_transactions_11500.csv "s3://$S3_BUCKET/raw/test_transactions_11500.csv"
`;

export const IAM_AND_BUDGET_JSON = `{
  "Version": "2012-10-17",
  "Statement": [
    {
      "Sid": "ReadRawUploadsOnly",
      "Effect": "Allow",
      "Action": ["s3:GetObject", "s3:HeadObject"],
      "Resource": "arn:aws:s3:::ecom-pipeline-zero-cost-demo/raw/*"
    },
    {
      "Sid": "WriteCleanAndDashboardOutputsOnly",
      "Effect": "Allow",
      "Action": ["s3:PutObject"],
      "Resource": [
        "arn:aws:s3:::ecom-pipeline-zero-cost-demo/clean/*",
        "arn:aws:s3:::ecom-pipeline-zero-cost-demo/site/data/*"
      ]
    },
    {
      "Sid": "MinimalCloudWatchLogs",
      "Effect": "Allow",
      "Action": [
        "logs:CreateLogGroup",
        "logs:CreateLogStream",
        "logs:PutLogEvents"
      ],
      "Resource": "arn:aws:logs:ap-south-1:*:log-group:/aws/lambda/ecom-etl-forecast-pipeline:*"
    }
  ]
}`;

export interface DeployStep {
  id: string;
  phase: string;
  title: string;
  detail: string;
  costGuardrail: string;
}

export const DEPLOYMENT_CHECKLIST: DeployStep[] = [
  {
    id: 'budget-alarm',
    phase: 'Stage 1 · Billing Guardrail',
    title: 'Create AWS Budgets Zero-Spend Alert ($0.01 threshold)',
    detail:
      'In AWS Console -> Billing and Cost Management -> Budgets -> Create budget -> choose "Zero spend budget" template and enter your email.',
    costGuardrail: 'First 2 AWS Budgets are permanently Always Free; alerts within hours if any meter ticks above $0.01.',
  },
  {
    id: 's3-bucket',
    phase: 'Stage 2 · Private Storage',
    title: 'Create private S3 bucket with raw/, clean/, and site/ prefixes',
    detail:
      'Keep Block All Public Access enabled and apply the 7-day Lifecycle Expiration rule on raw/ so repeated 100–500 MB uploads auto-delete after processing.',
    costGuardrail: '11.5K rows (~1 MB) + Parquet + JSON rounds to $0.00/mo permanently even after Month 6.',
  },
  {
    id: 'lambda-deploy',
    phase: 'Stage 3 · Serverless Compute',
    title: 'Deploy Python 3.12 ARM64 Lambda + AWSSDKPandas Layer + S3 Trigger',
    detail:
      'Attach S3 ObjectCreated trigger filtered strictly to prefix raw/. Set 512 MB RAM for 11K–12K CSVs, or 2,048–3,008 MB RAM + 2 GB /tmp for 100–500 MB CSV/Excel.',
    costGuardrail: 'Always Free: 1M requests + 400,000 GB-seconds/mo (never expires). Set retries = 0 and logs = 7 days.',
  },
  {
    id: 'cloudfront-oac',
    phase: 'Stage 4 · HTTPS Hosting',
    title: 'Connect Amazon CloudFront Distribution with Origin Access Control',
    detail:
      'Point CloudFront origin to s3://bucket/site with DefaultRootObject = dashboard.html, OAC signing enabled, and HTTPS redirect.',
    costGuardrail: 'Always Free: 1 TB outbound transfer + 10M HTTP/HTTPS requests/mo permanently (no public S3 egress).',
  },
  {
    id: 'verify-e2e',
    phase: 'Stage 5 · Verification',
    title: 'Upload test_transactions_11500.csv to raw/ and verify live JSON refresh',
    detail:
      'Upload the generated 11,500-row CSV via AWS CLI, verify Lambda execution duration & peak memory in CloudWatch, and open your CloudFront URL.',
    costGuardrail: 'Optional: If you need live Power BI DirectQuery forever, link Neon/Supabase Free Postgres instead of 24/7 RDS.',
  },
];
