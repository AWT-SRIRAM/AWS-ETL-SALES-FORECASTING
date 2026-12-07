-- ===========================================================================
-- analysis_queries.sql
-- Run these against the `fact_transactions` table produced by etl_pipeline.py
-- (PostgreSQL syntax; works unchanged once LOCAL_MODE=False and the table
--  lives in Postgres. For SQLite testing, DATE_TRUNC has no equivalent —
--  see the note in Query 1.)
-- ===========================================================================


-- ---------------------------------------------------------------------------
-- 1. ROLLING REVENUE TREND
-- Monthly revenue plus a 3-month rolling average, using a window function.
-- ---------------------------------------------------------------------------
WITH monthly_revenue AS (
    SELECT
        DATE_TRUNC('month', order_date)::date AS order_month,
        SUM(revenue)                          AS monthly_revenue
    FROM fact_transactions
    GROUP BY 1
)
SELECT
    order_month,
    monthly_revenue,
    ROUND(
        AVG(monthly_revenue) OVER (
            ORDER BY order_month
            ROWS BETWEEN 2 PRECEDING AND CURRENT ROW
        ), 2
    ) AS rolling_3mo_avg_revenue,
    ROUND(
        monthly_revenue - LAG(monthly_revenue) OVER (ORDER BY order_month),
        2
    ) AS mom_change
FROM monthly_revenue
ORDER BY order_month;


-- ---------------------------------------------------------------------------
-- 2. COHORT RETENTION
-- Group customers by the month of their first purchase ("cohort"), then
-- track what % of each cohort is still ordering in later months.
-- ---------------------------------------------------------------------------
WITH first_purchase AS (
    SELECT
        customer_id,
        DATE_TRUNC('month', MIN(order_date))::date AS cohort_month
    FROM fact_transactions
    GROUP BY customer_id
),
activity AS (
    SELECT
        f.customer_id,
        f.cohort_month,
        DATE_TRUNC('month', t.order_date)::date AS active_month
    FROM fact_transactions t
    JOIN first_purchase f ON f.customer_id = t.customer_id
),
cohort_size AS (
    SELECT cohort_month, COUNT(DISTINCT customer_id) AS cohort_customers
    FROM first_purchase
    GROUP BY cohort_month
),
cohort_activity AS (
    SELECT
        cohort_month,
        active_month,
        -- months since first purchase (cohort index)
        (EXTRACT(YEAR  FROM AGE(active_month, cohort_month)) * 12
       + EXTRACT(MONTH FROM AGE(active_month, cohort_month)))::int AS cohort_index,
        COUNT(DISTINCT customer_id) AS active_customers
    FROM activity
    GROUP BY cohort_month, active_month
)
SELECT
    ca.cohort_month,
    ca.cohort_index,
    ca.active_customers,
    cs.cohort_customers,
    ROUND(100.0 * ca.active_customers / cs.cohort_customers, 1) AS retention_pct
FROM cohort_activity ca
JOIN cohort_size cs ON cs.cohort_month = ca.cohort_month
ORDER BY ca.cohort_month, ca.cohort_index;


-- ---------------------------------------------------------------------------
-- 3. TOP-PERFORMING SEGMENTS
-- Rank category x region combinations by revenue, using RANK() and a CTE
-- to also show each segment's % share of total revenue.
-- ---------------------------------------------------------------------------
WITH segment_revenue AS (
    SELECT
        category,
        region,
        SUM(revenue)     AS segment_revenue,
        COUNT(DISTINCT customer_id) AS customers,
        COUNT(*)         AS orders
    FROM fact_transactions
    GROUP BY category, region
),
totals AS (
    SELECT SUM(segment_revenue) AS total_revenue FROM segment_revenue
)
SELECT
    s.category,
    s.region,
    s.segment_revenue,
    s.orders,
    s.customers,
    ROUND(100.0 * s.segment_revenue / t.total_revenue, 2) AS pct_of_total_revenue,
    RANK() OVER (ORDER BY s.segment_revenue DESC) AS revenue_rank
FROM segment_revenue s
CROSS JOIN totals t
ORDER BY revenue_rank
LIMIT 15;
