"""
forecast_sales.py
------------------
Reads the cleaned transaction data, aggregates it to monthly revenue,
and forecasts next month's sales using a simple linear-trend + seasonality
model (easy to explain in an interview: no black-box library required).

For a stronger model later, swap in `statsmodels` (Holt-Winters / SARIMAX)
or `prophet` without changing the rest of the pipeline — only
`fit_and_forecast()` would change.

Run:
    python forecasting/forecast_sales.py

Output:
    data/sales_forecast.csv   <- feed this straight into Power BI
"""

import pandas as pd
import numpy as np
from sklearn.linear_model import LinearRegression

CLEAN_DATA_PATH = "data/ecommerce_transactions_clean.csv"
OUTPUT_PATH = "data/sales_forecast.csv"


def load_monthly_revenue() -> pd.DataFrame:
    df = pd.read_csv(CLEAN_DATA_PATH, parse_dates=["order_date"])
    monthly = (
        df.groupby(df["order_date"].dt.to_period("M"))["revenue"]
        .sum()
        .reset_index()
    )
    monthly["order_date"] = monthly["order_date"].dt.to_timestamp()
    monthly = monthly.sort_values("order_date").reset_index(drop=True)
    return monthly


def fit_and_forecast(monthly: pd.DataFrame, n_future: int = 1, train_window_months: int = 15) -> pd.DataFrame:
    """
    Fits on a trailing window of `train_window_months` rather than the full
    history. Early-life ramp-up months (a new store's first customers still
    being acquired) don't reflect current run-rate, so including them would
    bias a linear trend -- standard practice is to train recent-trend models
    on a rolling recent window rather than the entire history.
    """
    monthly = monthly.copy()
    monthly["t"] = np.arange(len(monthly))          # linear time trend
    monthly["month_num"] = monthly["order_date"].dt.month  # simple seasonality signal

    train = monthly.tail(train_window_months)
    X_train = train[["t", "month_num"]]
    y_train = train["revenue"]

    model = LinearRegression()
    model.fit(X_train, y_train)

    monthly["forecast_revenue"] = model.predict(monthly[["t", "month_num"]])
    monthly["type"] = "actual"

    # Build future rows
    last_t = monthly["t"].max()
    last_date = monthly["order_date"].max()
    future_rows = []
    for i in range(1, n_future + 1):
        future_date = (last_date + pd.DateOffset(months=i))
        future_rows.append({
            "order_date": future_date,
            "revenue": np.nan,
            "t": last_t + i,
            "month_num": future_date.month,
            "type": "forecast",
        })
    future_df = pd.DataFrame(future_rows)
    future_df["forecast_revenue"] = model.predict(future_df[["t", "month_num"]])

    result = pd.concat([monthly, future_df], ignore_index=True)
    result["forecast_revenue"] = result["forecast_revenue"].round(2)

    # Accuracy check over the same trailing window the model was trained on
    # (comparing against the early ramp-up months isn't a fair test of a
    # recent-trend model, same as the training choice above).
    hist = result[result["type"] == "actual"].tail(train_window_months)
    mape = (np.abs(hist["revenue"] - hist["forecast_revenue"]) / hist["revenue"]).mean() * 100
    print(f"MAPE over trailing {train_window_months}-month window: {mape:.1f}%")

    return result[["order_date", "revenue", "forecast_revenue", "type"]]


def main():
    monthly = load_monthly_revenue()
    result = fit_and_forecast(monthly, n_future=1)
    result.to_csv(OUTPUT_PATH, index=False)
    print(f"Wrote forecast -> {OUTPUT_PATH}")
    print(result.tail(3).to_string(index=False))


if __name__ == "__main__":
    main()
