-- ===========================================================================
-- analysis_queries_sqlite.sql
-- SQLite-compatible versions of the queries in analysis_queries.sql
-- Run against data/warehouse.db produced by etl/etl_pipeline.py
-- ===========================================================================

-- 1. ROLLING REVENUE TREND
WITH monthly_revenue AS (
    SELECT
        strftime('%Y-%m-01', order_date) AS order_month,
        ROUND(SUM(revenue), 2)           AS monthly_revenue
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

-- 2. COHORT RETENTION
WITH first_purchase AS (
    SELECT
        customer_id,
        strftime('%Y-%m-01', MIN(order_date)) AS cohort_month
    FROM fact_transactions
    GROUP BY customer_id
),
activity AS (
    SELECT DISTINCT
        f.customer_id,
        f.cohort_month,
        strftime('%Y-%m-01', t.order_date) AS active_month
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
        (CAST(strftime('%Y', active_month) AS INTEGER) - CAST(strftime('%Y', cohort_month) AS INTEGER)) * 12
        + (CAST(strftime('%m', active_month) AS INTEGER) - CAST(strftime('%m', cohort_month) AS INTEGER)) AS cohort_index,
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

-- 3. TOP-PERFORMING SEGMENTS
WITH segment_revenue AS (
    SELECT
        category,
        region,
        ROUND(SUM(revenue), 2)      AS segment_revenue,
        COUNT(DISTINCT customer_id) AS customers,
        COUNT(*)                    AS orders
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
    RANK() OVER (ORDER BY s.segment_revenue DESC)         AS revenue_rank
FROM segment_revenue s
CROSS JOIN totals t
ORDER BY revenue_rank
LIMIT 15;

-- 4. MONTHLY CUSTOMER CHURN
WITH monthly_customers AS (
    SELECT DISTINCT
        strftime('%Y-%m-01', order_date) AS order_month,
        customer_id
    FROM fact_transactions
),
months AS (
    SELECT DISTINCT order_month FROM monthly_customers ORDER BY order_month
),
month_pairs AS (
    SELECT
        order_month,
        LAG(order_month) OVER (ORDER BY order_month) AS prev_month
    FROM months
),
churn_calc AS (
    SELECT
        mp.order_month,
        COUNT(DISTINCT prev.customer_id) AS prev_active,
        COUNT(DISTINCT CASE WHEN curr.customer_id IS NULL THEN prev.customer_id END) AS churned
    FROM month_pairs mp
    JOIN monthly_customers prev ON prev.order_month = mp.prev_month
    LEFT JOIN monthly_customers curr
        ON curr.order_month = mp.order_month AND curr.customer_id = prev.customer_id
    GROUP BY mp.order_month
)
SELECT
    order_month,
    prev_active,
    churned,
    ROUND(100.0 * churned / NULLIF(prev_active, 0), 1) AS churn_rate_pct
FROM churn_calc
ORDER BY order_month;
