# Power BI Dashboard Setup

Goal: a live-refresh report tracking **revenue, churn/retention, and
forecast accuracy**, sourced from the PostgreSQL warehouse this pipeline
loads.

## 1. Connect Power BI to PostgreSQL

1. Install the Npgsql driver (Power BI's Postgres connector needs it):
   https://github.com/npgsql/npgsql/releases
2. In Power BI Desktop: **Get Data → Database → PostgreSQL database**.
3. Enter your `POSTGRES_HOST` and `POSTGRES_DB`. Choose **DirectQuery** if
   you want the dashboard to always show the latest warehouse data without
   re-publishing (true "live-refresh"), or **Import** for faster visuals
   with a scheduled refresh instead.
4. Load these as queries (paste the matching block from
   `sql/analysis_queries.sql`, or load `fact_transactions` directly and
   build measures with DAX instead — either works):
   - `fact_transactions` (raw fact table)
   - Query 1 → `monthly_revenue_trend`
   - Query 2 → `cohort_retention`
   - Query 3 → `top_segments`
5. Also import `data/sales_forecast.csv` (**Get Data → Text/CSV**) for the
   forecast-vs-actual visual — this is the output of
   `forecasting/forecast_sales.py`.

## 2. Suggested pages / visuals

**Page 1 — Revenue Overview**
- Card visuals: total revenue, total orders, total customers (from
  `fact_transactions`)
- Line chart: `monthly_revenue_trend` — `monthly_revenue` vs
  `rolling_3mo_avg_revenue`, month on the x-axis
- Bar chart: `top_segments` — revenue by category/region, sorted by
  `revenue_rank`

**Page 2 — Retention / Churn**
- Matrix visual: `cohort_retention` — cohort_month on rows, cohort_index on
  columns, `retention_pct` as values (classic cohort heatmap — apply
  conditional formatting/color scale)
- Line chart: retention_pct by cohort_index, one line per cohort, to see
  whether newer cohorts retain better or worse than older ones
- Churn rate can be derived as `100 - retention_pct` if you want a "churn"
  labeled card instead

**Page 3 — Forecast**
- Line chart from `sales_forecast.csv`: `revenue` (actual) and
  `forecast_revenue` (forecast) over `order_date`, so the forecast month
  visibly extends past the actuals
- Card visual: next month's `forecast_revenue`
- Optional card: forecast MAPE, printed by `forecast_sales.py` when it
  runs — track it over time as a simple "forecast accuracy" KPI by logging
  it manually or appending it to a small `forecast_accuracy_log.csv`

## 3. "Live-refresh" behavior

- **DirectQuery** mode: every time the report is opened (or on a manual
  refresh click), Power BI queries Postgres directly — no scheduled
  refresh needed, but visuals can be slower on large tables.
- **Import mode**: faster visuals, but needs a refresh schedule. In
  Power BI Service: **Dataset → Settings → Scheduled refresh**, and set up
  a gateway if Postgres isn't publicly reachable. Pair this with a cron job
  or Airflow schedule that re-runs `etl_pipeline.py` daily so there's new
  data for each scheduled refresh to pick up.

## 4. Talking points for interviews

- Why DirectQuery vs Import was chosen (freshness vs performance trade-off)
- Why the forecast model retrains on a trailing window instead of full
  history (avoids bias from early "ramp-up" months — see the docstring in
  `forecasting/forecast_sales.py`)
- How cohort retention was computed entirely in SQL (CTEs + `AGE()`) rather
  than pulled into Python, to keep it queryable/reusable outside this one
  script
