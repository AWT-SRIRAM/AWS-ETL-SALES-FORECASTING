import os
import sqlite3
import unittest
import pandas as pd

from etl import etl_pipeline
from forecasting import forecast_sales
from sql import run_queries


class TestCloudPipeline(unittest.TestCase):
    def test_etl_and_warehouse(self):
        etl_pipeline.main()
        self.assertTrue(os.path.exists("data/warehouse.db"))
        self.assertTrue(os.path.exists("data/ecommerce_transactions_clean.csv"))

        con = sqlite3.connect("data/warehouse.db")
        count = con.execute("SELECT COUNT(*) FROM fact_transactions").fetchone()[0]
        con.close()
        self.assertGreaterEqual(count, 10000)

    def test_forecasting(self):
        forecast_sales.main()
        self.assertTrue(os.path.exists("data/sales_forecast.csv"))
        df = pd.read_csv("data/sales_forecast.csv")
        self.assertIn("forecast", df["type"].values)
        self.assertGreater(df["forecast_revenue"].iloc[-1], 0)

    def test_sql_queries(self):
        payload = run_queries.run_all()
        self.assertGreater(payload["kpis"]["total_revenue"], 0)
        self.assertGreater(len(payload["rolling_revenue"]), 0)
        self.assertGreater(len(payload["cohort_retention"]), 0)
        self.assertGreater(len(payload["top_segments"]), 0)
        self.assertGreater(len(payload["churn"]), 0)
        self.assertTrue(os.path.exists("data/dashboard_data.json"))


if __name__ == "__main__":
    unittest.main()
