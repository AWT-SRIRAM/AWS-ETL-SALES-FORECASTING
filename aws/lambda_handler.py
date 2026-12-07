"""
aws/lambda_handler.py
---------------------
Zero-Cost Serverless AWS Lambda Handler (Python 3.12 ARM64).
Works permanently free with AWS S3 OR Cloudflare R2 (10 GB Always Free, $0 egress)
by setting optional S3_ENDPOINT_URL.

Supports:
- Standard 11K-12K row CSV (~1 MB) on 512 MB RAM
- Heavy 100-500 MB CSV or Excel (.xlsx) via 50K-row chunked streaming into /tmp SQLite
"""

import json
import os
import sqlite3
import urllib.parse
import boto3
import numpy as np
import pandas as pd

CHUNK_SIZE = 50_000


def get_s3_client():
    endpoint_url = os.environ.get("S3_ENDPOINT_URL") or None
    return boto3.client(
        "s3",
        region_name=os.environ.get("AWS_REGION", "ap-south-1"),
        endpoint_url=endpoint_url,
    )


def clean_chunk(df: pd.DataFrame, medians: dict[str, float]) -> pd.DataFrame:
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
    else:
        raise ValueError(f"Unsupported file format: {local_path}")


def df_to_records(df: pd.DataFrame) -> list[dict]:
    return df.astype(object).where(pd.notnull(df), None).to_dict(orient="records")


def compute_analytics_and_forecast(con: sqlite3.Connection) -> dict:
    kpis = pd.read_sql_query(
        """
        SELECT ROUND(SUM(revenue), 2) AS total_revenue,
               COUNT(*) AS total_orders,
               COUNT(DISTINCT customer_id) AS total_customers
        FROM fact_transactions
        """,
        con,
    ).iloc[0].to_dict()

    rolling_df = pd.read_sql_query(
        """
        WITH monthly_revenue AS (
            SELECT order_month, ROUND(SUM(revenue), 2) AS monthly_revenue
            FROM fact_transactions
            GROUP BY order_month
        )
        SELECT order_month,
               monthly_revenue,
               ROUND(AVG(monthly_revenue) OVER (
                   ORDER BY order_month ROWS BETWEEN 2 PRECEDING AND CURRENT ROW
               ), 2) AS rolling_3mo_avg_revenue,
               ROUND(monthly_revenue - LAG(monthly_revenue) OVER (ORDER BY order_month), 2) AS mom_change
        FROM monthly_revenue
        ORDER BY order_month
        """,
        con,
    )

    segments_df = pd.read_sql_query(
        """
        WITH segment_revenue AS (
            SELECT category, region,
                   ROUND(SUM(revenue), 2) AS segment_revenue,
                   COUNT(DISTINCT customer_id) AS customers,
                   COUNT(*) AS orders
            FROM fact_transactions
            GROUP BY category, region
        ),
        totals AS (SELECT SUM(segment_revenue) AS total_revenue FROM segment_revenue)
        SELECT s.category, s.region, s.segment_revenue, s.orders, s.customers,
               ROUND(100.0 * s.segment_revenue / t.total_revenue, 2) AS pct_of_total_revenue,
               RANK() OVER (ORDER BY s.segment_revenue DESC) AS revenue_rank
        FROM segment_revenue s CROSS JOIN totals t
        ORDER BY revenue_rank
        LIMIT 15
        """,
        con,
    )

    cohort_df = pd.read_sql_query(
        """
        WITH first_purchase AS (
            SELECT customer_id, MIN(order_month) AS cohort_month
            FROM fact_transactions GROUP BY customer_id
        ),
        cohort_size AS (
            SELECT cohort_month, COUNT(DISTINCT customer_id) AS cohort_customers
            FROM first_purchase GROUP BY cohort_month
        ),
        cohort_activity AS (
            SELECT f.cohort_month,
                   ((CAST(strftime('%Y', t.order_month) AS INT) - CAST(strftime('%Y', f.cohort_month) AS INT)) * 12
                    + (CAST(strftime('%m', t.order_month) AS INT) - CAST(strftime('%m', f.cohort_month) AS INT))) AS cohort_index,
                   COUNT(DISTINCT t.customer_id) AS active_customers
            FROM fact_transactions t
            JOIN first_purchase f ON f.customer_id = t.customer_id
            GROUP BY f.cohort_month, cohort_index
        )
        SELECT ca.cohort_month, ca.cohort_index, ca.active_customers, cs.cohort_customers,
               ROUND(100.0 * ca.active_customers / cs.cohort_customers, 1) AS retention_pct
        FROM cohort_activity ca
        JOIN cohort_size cs ON cs.cohort_month = ca.cohort_month
        ORDER BY ca.cohort_month, ca.cohort_index
        """,
        con,
    )

    churn_df = pd.read_sql_query(
        """
        WITH monthly_customers AS (
            SELECT DISTINCT order_month, customer_id FROM fact_transactions
        ),
        months AS (
            SELECT DISTINCT order_month,
                   LAG(order_month) OVER (ORDER BY order_month) AS prev_month
            FROM monthly_customers
        )
        SELECT m.order_month,
               COUNT(DISTINCT prev_c.customer_id) AS prev_month_customers,
               COUNT(DISTINCT curr_c.customer_id) AS retained_customers,
               COUNT(DISTINCT prev_c.customer_id) - COUNT(DISTINCT curr_c.customer_id) AS churned_customers,
               ROUND(100.0 * (COUNT(DISTINCT prev_c.customer_id) - COUNT(DISTINCT curr_c.customer_id))
                     / COUNT(DISTINCT prev_c.customer_id), 1) AS churn_rate_pct
        FROM months m
        JOIN monthly_customers prev_c ON prev_c.order_month = m.prev_month
        LEFT JOIN monthly_customers curr_c
               ON curr_c.order_month = m.order_month AND curr_c.customer_id = prev_c.customer_id
        WHERE m.prev_month IS NOT NULL
        GROUP BY m.order_month
        ORDER BY m.order_month
        """,
        con,
    )

    # Lightweight NumPy OLS linear regression (exact match for sklearn LinearRegression on [t, month_num])
    t = np.arange(len(rolling_df))
    month_num = pd.to_datetime(rolling_df["order_month"]).dt.month.to_numpy()
    y = rolling_df["monthly_revenue"].to_numpy(dtype=float)
    win = min(15, len(rolling_df))
    X_tr = np.column_stack([np.ones(win), t[-win:], month_num[-win:]])
    beta, *_ = np.linalg.lstsq(X_tr, y[-win:], rcond=None)
    X_all = np.column_stack([np.ones(len(t)), t, month_num])
    preds = np.round(X_all @ beta, 2)

    forecast_records = [
        {
            "order_date": rolling_df["order_month"].iloc[i],
            "revenue": float(y[i]),
            "forecast_revenue": float(preds[i]),
            "type": "actual",
        }
        for i in range(len(rolling_df))
    ]

    mape = float(np.mean(np.abs(y[-win:] - preds[-win:]) / np.maximum(y[-win:], 1.0)) * 100.0)
    forecast_accuracy_pct = round(max(0.0, 100.0 - mape), 1)

    next_dt = pd.to_datetime(rolling_df["order_month"].iloc[-1]) + pd.DateOffset(months=1)
    next_pred = float(np.round(beta[0] + beta[1] * len(t) + beta[2] * next_dt.month, 2))
    forecast_records.append(
        {
            "order_date": next_dt.strftime("%Y-%m-%d"),
            "revenue": None,
            "forecast_revenue": next_pred,
            "type": "forecast",
        }
    )

    return {
        "kpis": {
            "total_revenue": float(kpis["total_revenue"]),
            "total_orders": int(kpis["total_orders"]),
            "total_customers": int(kpis["total_customers"]),
            "latest_churn_pct": float(churn_df["churn_rate_pct"].iloc[-1]) if not churn_df.empty else None,
            "forecast_accuracy_pct": forecast_accuracy_pct,
            "next_month_forecast": {
                "month": next_dt.strftime("%Y-%m-%d"),
                "predicted_revenue": next_pred,
            },
        },
        "rolling_revenue": df_to_records(rolling_df),
        "cohort_retention": df_to_records(cohort_df),
        "top_segments": df_to_records(segments_df),
        "churn": df_to_records(churn_df),
        "forecast": forecast_records,
    }


def handler(event, _context):
    s3 = get_s3_client()
    record = event["Records"][0]["s3"]
    bucket = record["bucket"]["name"]
    key = urllib.parse.unquote_plus(record["object"]["key"])
    ext = os.path.splitext(key)[1].lower()
    local_in = f"/tmp/input{ext}"
    db_path = "/tmp/warehouse.db"

    s3.download_file(bucket, key, local_in)

    price_samples: dict[str, list[float]] = {}
    for chunk in iter_source_chunks(local_in):
        chunk["category"] = chunk["category"].astype(str).str.strip().str.title()
        chunk["unit_price"] = pd.to_numeric(chunk["unit_price"], errors="coerce")
        for cat, grp in chunk.dropna(subset=["unit_price"]).groupby("category")["unit_price"]:
            bucket_vals = price_samples.setdefault(str(cat), [])
            if len(bucket_vals) < 10_000:
                bucket_vals.extend(grp.tolist()[: 10_000 - len(bucket_vals)])
    medians = {k: float(np.median(v)) for k, v in price_samples.items() if v}

    if os.path.exists(db_path):
        os.remove(db_path)
    con = sqlite3.connect(db_path)
    try:
        first = True
        for chunk in iter_source_chunks(local_in):
            cleaned = clean_chunk(chunk, medians)
            cleaned.to_sql("fact_transactions", con, if_exists="replace" if first else "append", index=False)
            first = False
        payload = compute_analytics_and_forecast(con)
    finally:
        con.close()
        if os.path.exists(local_in):
            os.remove(local_in)

    output_key = os.environ.get("OUTPUT_JSON_KEY", "site/data/dashboard_data.json")
    s3.put_object(
        Bucket=bucket,
        Key=output_key,
        Body=json.dumps(payload, allow_nan=False).encode("utf-8"),
        ContentType="application/json",
        CacheControl="public, max-age=60",
    )

    return {
        "statusCode": 200,
        "body": json.dumps({"orders": payload["kpis"]["total_orders"], "output_key": output_key}),
    }
