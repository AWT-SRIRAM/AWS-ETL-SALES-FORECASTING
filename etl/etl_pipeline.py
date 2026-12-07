"""
etl_pipeline.py
----------------
End-to-end ETL: S3 (raw CSV) -> pandas (clean/transform) -> PostgreSQL.

This is written to run for real against AWS + Postgres. If you don't have
those set up yet, flip LOCAL_MODE=True at the top: it reads the CSV from
disk instead of S3 and writes to a local SQLite file instead of Postgres,
so you can prove the pipeline logic works before wiring up the cloud
pieces. Swapping LOCAL_MODE back to False needs zero code changes below
main() other than filling in your real credentials/env vars.

Install (real mode):
    pip install boto3 pandas sqlalchemy psycopg2-binary python-dotenv

Environment variables expected (real mode):
    AWS_ACCESS_KEY_ID, AWS_SECRET_ACCESS_KEY, AWS_REGION
    S3_BUCKET, S3_KEY                (e.g. "raw/ecommerce_transactions_raw.csv")
    POSTGRES_HOST, POSTGRES_PORT, POSTGRES_DB, POSTGRES_USER, POSTGRES_PASSWORD
"""

import io
import os
import logging
import pandas as pd

LOCAL_MODE = True  # set False once your AWS + Postgres creds are ready

logging.basicConfig(level=logging.INFO, format="%(asctime)s | %(levelname)s | %(message)s")
log = logging.getLogger("etl")


# ---------------------------------------------------------------------------
# EXTRACT
# ---------------------------------------------------------------------------
def extract() -> pd.DataFrame:
    if LOCAL_MODE:
        path = "data/ecommerce_transactions_raw.csv"
        log.info(f"[LOCAL_MODE] Reading {path}")
        return pd.read_csv(path)

    import boto3
    bucket = os.environ["S3_BUCKET"]
    key = os.environ["S3_KEY"]
    log.info(f"Pulling s3://{bucket}/{key}")
    s3 = boto3.client("s3", region_name=os.environ.get("AWS_REGION", "ap-south-1"))
    obj = s3.get_object(Bucket=bucket, Key=key)
    return pd.read_csv(io.BytesIO(obj["Body"].read()))


# ---------------------------------------------------------------------------
# TRANSFORM
# ---------------------------------------------------------------------------
def transform(df: pd.DataFrame) -> pd.DataFrame:
    n_start = len(df)

    # 1. Drop exact duplicates (e.g. re-sent export files)
    df = df.drop_duplicates()

    # 2. Normalize text fields (whitespace, casing)
    for col in ["region", "channel", "category", "product"]:
        df[col] = df[col].astype(str).str.strip().str.title()

    # 3. Fix bad quantities (negative -> absolute value; treat as data entry error)
    df["quantity"] = df["quantity"].abs()

    # 4. Handle missing unit_price: impute with the category median
    df["unit_price"] = df.groupby("category")["unit_price"].transform(
        lambda s: s.fillna(s.median())
    )

    # 5. Types
    df["order_date"] = pd.to_datetime(df["order_date"])
    df["quantity"] = df["quantity"].astype(int)
    df["unit_price"] = df["unit_price"].round(2)

    # 6. Derived columns used downstream by SQL + forecasting + Power BI
    df["revenue"] = (df["quantity"] * df["unit_price"]).round(2)
    df["order_month"] = df["order_date"].dt.to_period("M").dt.to_timestamp()

    n_end = len(df)
    log.info(f"Transform complete: {n_start:,} raw rows -> {n_end:,} clean rows "
              f"({n_start - n_end} duplicates removed)")
    return df


# ---------------------------------------------------------------------------
# LOAD
# ---------------------------------------------------------------------------
def load(df: pd.DataFrame, table_name: str = "fact_transactions"):
    if LOCAL_MODE:
        import sqlite3
        path = "data/warehouse.db"
        log.info(f"[LOCAL_MODE] Writing {len(df):,} rows -> sqlite:{path} ({table_name})")
        con = sqlite3.connect(path)
        df.to_sql(table_name, con, if_exists="replace", index=False)
        con.close()
        return

    from sqlalchemy import create_engine
    user = os.environ["POSTGRES_USER"]
    pwd = os.environ["POSTGRES_PASSWORD"]
    host = os.environ["POSTGRES_HOST"]
    port = os.environ.get("POSTGRES_PORT", "5432")
    db = os.environ["POSTGRES_DB"]

    engine = create_engine(f"postgresql+psycopg2://{user}:{pwd}@{host}:{port}/{db}")
    log.info(f"Writing {len(df):,} rows -> postgres:{db}.{table_name}")
    df.to_sql(table_name, engine, if_exists="replace", index=False, method="multi", chunksize=2000)


def main():
    df_raw = extract()
    df_clean = transform(df_raw)
    load(df_clean)
    # Also drop a clean CSV for the forecasting script / manual inspection
    df_clean.to_csv("data/ecommerce_transactions_clean.csv", index=False)
    log.info("Pipeline finished successfully.")


if __name__ == "__main__":
    main()
