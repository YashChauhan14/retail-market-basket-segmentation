# Retail Market Basket & Customer Segmentation

A browser-based retail analytics dashboard featuring Apriori association-rule mining and K-Means customer segmentation. Hosted as a static site on GitHub Pages.

## Features

- KPI cards: orders, customers, products and revenue.
- Apriori frequent itemset mining and association rules.
- Adjustable minimum support and minimum lift.
- Support, confidence and lift metrics.
- K-Means customer segmentation using order frequency and total spend.
- Standardized features and silhouette score.
- CSV upload and transaction-level data preview.
- All uploaded data is processed locally in the visitor's browser.

## Run locally

You can open `index.html` directly in a modern browser. For a local web server, run:

```bash
python -m http.server 8000
```

Then open `http://localhost:8000`.

The dashboard loads Chart.js and PapaParse from public CDNs, so an internet connection is required for those libraries.

## CSV format

The uploaded CSV must contain these exact column names:

```text
InvoiceNo,CustomerID,Item,Quantity,UnitPrice
```

Each row should represent one product line in an invoice. Quantity and UnitPrice must be non-negative numeric values.

## Deploy with GitHub Pages

1. Push these files to the root of a GitHub repository.
2. Open repository **Settings → Pages**.
3. Under **Build and deployment**, select **Deploy from a branch**.
4. Select branch `main` and folder `/ (root)`.
5. Click **Save**.
6. Wait for GitHub Pages to publish the site. The URL will usually be:
   `https://YOUR-USERNAME.github.io/REPOSITORY-NAME/`

## Algorithms

### Apriori
Transactions are converted into sets of items. Frequent itemsets are generated level-wise using the Apriori property: every subset of a frequent itemset must also be frequent. Rules are generated from frequent itemsets and filtered by minimum lift.

### K-Means
Customer-level features are order frequency and total spend. Both features are standardized before clustering. K-Means uses deterministic seeded initialization and iterative centroid updates. Silhouette score is calculated using pairwise distances in standardized feature space.

## Limitations

- This is a client-side portfolio demonstration, not a production retail decision system.
- The sample transaction data is synthetic and generated in the browser.
- The implementation is designed for small-to-medium CSV files; very large datasets may be slow in a browser.
- Third-party chart and CSV parsing libraries are loaded from CDNs.
