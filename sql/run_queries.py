"""
run_queries.py
--------------
Runs the SQLite analytics queries against data/warehouse.db, prints summaries,
and exports data/dashboard_data.json for dashboard.html.
"""

import json
import os
import sqlite3
import pandas as pd

DB_PATH = "data/warehouse.db"
SQL_PATH = "sql/analysis_queries_sqlite.sql"
FORECAST_PATH = "data/sales_forecast.csv"
OUT_JSON = "data/dashboard_data.json"


def split_sql_statements(sql_text: str) -> list[str]:
    statements = []
    current = []
    for line in sql_text.splitlines():
        stripped = line.strip()
        if stripped.startswith("--") or not stripped:
            continue
        current.append(line)
        if stripped.endswith(";"):
            statements.append("\n".join(current))
            current = []
    if current:
        statements.append("\n".join(current))
    return statements


def run_all() -> dict:
    with open(SQL_PATH, "r", encoding="utf-8") as f:
        queries = split_sql_statements(f.read())

    con = sqlite3.connect(DB_PATH)
    try:
        rolling_df = pd.read_sql_query(queries[0], con)
        cohort_df = pd.read_sql_query(queries[1], con)
        segments_df = pd.read_sql_query(queries[2], con)
        churn_df = pd.read_sql_query(queries[3], con)

        kpis = pd.read_sql_query(
            """
            SELECT
                ROUND(SUM(revenue), 2) AS total_revenue,
                COUNT(*) AS total_orders,
                COUNT(DISTINCT customer_id) AS total_customers
            FROM fact_transactions
            """,
            con,
        ).iloc[0].to_dict()
    finally:
        con.close()

    forecast_records = []
    forecast_accuracy_pct = None
    next_month_forecast = None

    if os.path.exists(FORECAST_PATH):
        fc = pd.read_csv(FORECAST_PATH)
        fc["order_date"] = pd.to_datetime(fc["order_date"]).dt.strftime("%Y-%m-%d")
        hist = fc[fc["type"] == "actual"].tail(15).dropna(subset=["revenue", "forecast_revenue"])
        if not hist.empty:
            mape = ((hist["revenue"] - hist["forecast_revenue"]).abs() / hist["revenue"]).mean() * 100
            forecast_accuracy_pct = round(100.0 - mape, 1)
        future = fc[fc["type"] == "forecast"]
        if not future.empty:
            next_month_forecast = {
                "month": future.iloc[0]["order_date"],
                "predicted_revenue": round(float(future.iloc[0]["forecast_revenue"]), 2),
            }
        forecast_records = fc.where(pd.notnull(fc), None).to_dict(orient="records")

    latest_churn_pct = float(churn_df["churn_rate_pct"].iloc[-1]) if not churn_df.empty else None

    payload = {
        "kpis": {
            "total_revenue": float(kpis["total_revenue"]),
            "total_orders": int(kpis["total_orders"]),
            "total_customers": int(kpis["total_customers"]),
            "latest_churn_pct": latest_churn_pct,
            "forecast_accuracy_pct": forecast_accuracy_pct,
            "next_month_forecast": next_month_forecast,
        },
        "rolling_revenue": rolling_df.where(pd.notnull(rolling_df), None).to_dict(orient="records"),
        "cohort_retention": cohort_df.where(pd.notnull(cohort_df), None).to_dict(orient="records"),
        "top_segments": segments_df.where(pd.notnull(segments_df), None).to_dict(orient="records"),
        "churn": churn_df.where(pd.notnull(churn_df), None).to_dict(orient="records"),
        "forecast": forecast_records,
    }

    with open(OUT_JSON, "w", encoding="utf-8") as f:
        json.dump(payload, f, indent=2)

    return payload


def main():
    payload = run_all()
    print("=== KPIs ===")
    print(json.dumps(payload["kpis"], indent=2))
    print("\n=== Top 5 Segments ===")
    print(pd.DataFrame(payload["top_segments"]).head(5).to_string(index=False))
    print(f"\nExported dashboard data -> {OUT_JSON}")


if __name__ == "__main__":
    main()
