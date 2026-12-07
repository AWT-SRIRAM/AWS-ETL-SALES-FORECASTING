# End-to-End Cloud Data Pipeline & Sales Forecasting Dashboard

An ETL pipeline that pulls raw e-commerce transactions from AWS S3, cleans
and transforms them with Python/Pandas, loads them into PostgreSQL, and
powers a live-refresh Power BI dashboard with SQL-driven analysis and a
next-month sales forecast.

## Architecture

```mermaid
flowchart LR
    A[Raw CSV export<br/>10K+ transactions] -->|upload| B[(AWS S3<br/>raw/ bucket)]
    B -->|extract| C[Python + Pandas<br/>clean & transform]
    C -->|load| D[(PostgreSQL<br/>fact_transactions)]
    D -->|SQL: window fns, CTEs| E[Rolling revenue<br/>Cohort retention<br/>Top segments]
    C -->|monthly revenue| F[Forecast model<br/>scikit-learn]
    D --> G[Power BI<br/>live-refresh dashboard]
    E --> G
    F --> G
```

## Project layout

```
cloud-pipeline-project/
├── data/
│   ├── generate_data.py            # builds the 12K-row sample dataset
│   ├── ecommerce_transactions_raw.csv
│   ├── ecommerce_transactions_clean.csv   (created by the ETL run)
│   └── sales_forecast.csv                 (created by the forecast run)
├── etl/
│   └── etl_pipeline.py             # S3 -> pandas clean/transform -> PostgreSQL
├── sql/
│   └── analysis_queries.sql        # rolling revenue, cohort retention, top segments
├── forecasting/
│   └── forecast_sales.py           # next-month revenue forecast
└── powerbi/
    └── dashboard_setup.md          # how to build the Power BI report
```

## How this maps to the resume bullet

| Resume claim | Where it lives |
|---|---|
| "Automated ETL pipeline on AWS (S3 → Python/Pandas → PostgreSQL)" | `etl/etl_pipeline.py` |
| "ingesting 10K+ e-commerce transaction records" | `data/generate_data.py` produces ~12,000 rows |
| "SQL queries (window functions, CTEs) for rolling revenue trends, cohort retention, top-performing segments" | `sql/analysis_queries.sql` |
| "forecasted next-month sales in Python" | `forecasting/forecast_sales.py` |
| "live-refresh Power BI dashboard tracking revenue, churn, and forecast accuracy" | `powerbi/dashboard_setup.md` |

## Setup — try it locally first (no AWS/Postgres needed)

Every script has a `LOCAL_MODE` flag. In local mode, S3 is simulated by
reading the CSV from disk, and PostgreSQL is simulated with a local SQLite
file (`data/warehouse.db`), so you can prove the whole pipeline end-to-end
today, then swap in real cloud credentials later without touching the logic.

```bash
pip install pandas numpy scikit-learn

python data/generate_data.py        # 1. create the raw dataset
python etl/etl_pipeline.py          # 2. clean + load -> data/warehouse.db
python forecasting/forecast_sales.py # 3. forecast next month's revenue
```

Then open `sql/analysis_queries.sql` in any SQLite/Postgres client pointed
at `data/warehouse.db` (or paste queries into `sqlite3 data/warehouse.db`,
swapping `DATE_TRUNC('month', x)` for `strftime('%Y-%m-01', x)` since
SQLite doesn't have `DATE_TRUNC`).

## Going live on AWS + PostgreSQL

1. **S3**: create a bucket, upload `ecommerce_transactions_raw.csv` to
   `raw/ecommerce_transactions_raw.csv`. Create an IAM user with
   `s3:GetObject` on that bucket and note the access key/secret.
2. **PostgreSQL**: spin up a free-tier RDS Postgres instance (or use a local
   Postgres install for a zero-cost demo). Create a database, e.g. `salesdb`.
3. Set environment variables (or a `.env` file):
   ```
   AWS_ACCESS_KEY_ID=...
   AWS_SECRET_ACCESS_KEY=...
   AWS_REGION=ap-south-1
   S3_BUCKET=your-bucket-name
   S3_KEY=raw/ecommerce_transactions_raw.csv
   POSTGRES_HOST=your-rds-endpoint.rds.amazonaws.com
   POSTGRES_PORT=5432
   POSTGRES_DB=salesdb
   POSTGRES_USER=...
   POSTGRES_PASSWORD=...
   ```
4. In `etl/etl_pipeline.py`, set `LOCAL_MODE = False`.
5. `pip install boto3 sqlalchemy psycopg2-binary python-dotenv`
6. Run `python etl/etl_pipeline.py` — it now reads from S3 and writes to
   Postgres.
7. Point Power BI's PostgreSQL connector at the same RDS instance
   (see `powerbi/dashboard_setup.md`).

## Notes on the sample data

`generate_data.py` builds a synthetic but realistic dataset: ~12,000
transactions across 1,800 customers from Jan 2024–Aug 2026, with a mild
growth trend, holiday-season (Nov/Dec) seasonality, and a Feb dip — plus
~3% intentionally "dirty" rows (missing prices, bad quantities, messy text)
so the cleaning step in `etl_pipeline.py` has real work to do and is worth
describing in an interview.
