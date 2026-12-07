"""
generate_data.py
-----------------
Creates a synthetic e-commerce transactions dataset of 10,000+ rows.
Use this to simulate the "raw data" that would normally land in your
S3 bucket (e.g. exported daily from an order-management system).

Run:
    python generate_data.py

Output:
    data/ecommerce_transactions_raw.csv
"""

import numpy as np
import pandas as pd
from datetime import datetime, timedelta

np.random.seed(42)

N_ROWS = 12000
N_CUSTOMERS = 1800

CATEGORIES = {
    "Electronics": ["Wireless Earbuds", "Smartphone Case", "Bluetooth Speaker", "Laptop Stand", "USB-C Cable"],
    "Home & Kitchen": ["Air Fryer", "Coffee Maker", "Non-stick Pan", "Blender", "Storage Containers"],
    "Fashion": ["Cotton T-Shirt", "Running Shoes", "Denim Jacket", "Backpack", "Sunglasses"],
    "Beauty": ["Face Serum", "Sunscreen SPF50", "Shampoo", "Lip Balm", "Face Wash"],
    "Sports": ["Yoga Mat", "Dumbbell Set", "Water Bottle", "Resistance Bands", "Football"],
}
REGIONS = ["South", "North", "East", "West", "Central"]
CHANNELS = ["Website", "Mobile App", "Marketplace"]

start_date = datetime(2024, 1, 1)
end_date = datetime(2026, 8, 31)  # keep the last month whole, not a partial month
date_range_days = (end_date - start_date).days
n_months = 32  # Jan 2024 -> Aug 2026

# Give customers a "first seen" date spread evenly across the whole period
# (mild front-loading only) so the customer base doesn't itself ramp up --
# that keeps overall revenue growth roughly linear instead of compounding
# with the demand trend below. Still gives cohort analysis real variation.
customer_ids = [f"CUST{str(i).zfill(5)}" for i in range(1, N_CUSTOMERS + 1)]
month_weights = np.linspace(1.3, 1.0, n_months)  # most customers acquired early
month_weights = month_weights / month_weights.sum()
acquisition_month = np.random.choice(n_months, size=N_CUSTOMERS, p=month_weights)
customer_first_seen = {
    cid: start_date + timedelta(days=int(acquisition_month[i] * 30 + np.random.randint(0, 28)))
    for i, cid in enumerate(customer_ids)
}
customer_first_seen = {k: min(v, end_date) for k, v in customer_first_seen.items()}

# Monthly demand weights: gentle overall growth trend + seasonal bump in
# Nov/Dec (holiday shopping) and a small dip in Feb, like a real retailer.
month_labels = [(start_date + pd.DateOffset(months=m)) for m in range(n_months)]
trend = np.linspace(1.0, 1.35, n_months)
seasonality = np.array([1.0 if d.month not in (11, 12, 2) else (1.35 if d.month in (11, 12) else 0.85)
                         for d in month_labels])
month_demand = trend * seasonality
month_demand = month_demand / month_demand.sum()

rows = []
for i in range(1, N_ROWS + 1):
    cust = np.random.choice(customer_ids)
    first_seen = customer_first_seen[cust]

    # Pick an order month weighted by month_demand, but never before the
    # customer's first-seen month; retry a few times if it lands too early.
    for _ in range(5):
        m = np.random.choice(n_months, p=month_demand)
        candidate_month = start_date + pd.DateOffset(months=int(m))
        if candidate_month >= datetime(first_seen.year, first_seen.month, 1):
            break
    order_date = candidate_month + timedelta(days=np.random.randint(0, 27))
    order_date = min(max(order_date, first_seen), end_date)

    category = np.random.choice(list(CATEGORIES.keys()))
    product = np.random.choice(CATEGORIES[category])
    quantity = np.random.randint(1, 6)
    base_price = {
        "Electronics": 1800, "Home & Kitchen": 1400, "Fashion": 900,
        "Beauty": 450, "Sports": 700,
    }[category]
    unit_price = round(base_price * np.random.uniform(0.6, 1.8), 2)

    # ~3% of rows get intentionally messy for the cleaning step to fix
    dirty_roll = np.random.random()
    row = {
        "order_id": f"ORD{100000 + i}",
        "customer_id": cust,
        "order_date": order_date.strftime("%Y-%m-%d"),
        "category": category,
        "product": product,
        "quantity": quantity,
        "unit_price": unit_price,
        "region": np.random.choice(REGIONS),
        "channel": np.random.choice(CHANNELS),
    }

    if dirty_roll < 0.01:
        row["unit_price"] = None  # missing price
    elif dirty_roll < 0.02:
        row["quantity"] = -abs(quantity)  # bad quantity (return glitch)
    elif dirty_roll < 0.03:
        row["region"] = row["region"].lower() + "  "  # inconsistent casing/whitespace

    rows.append(row)

df = pd.DataFrame(rows)
# A handful of exact duplicate rows, like a re-sent export
dupes = df.sample(40, random_state=1)
df = pd.concat([df, dupes], ignore_index=True)

out_path = "data/ecommerce_transactions_raw.csv"
df.to_csv(out_path, index=False)
print(f"Wrote {len(df):,} rows -> {out_path}")
