import streamlit as st
import pandas as pd
import numpy as np
import matplotlib.pyplot as plt
from mlxtend.frequent_patterns import apriori, association_rules
from sklearn.preprocessing import StandardScaler
from sklearn.cluster import KMeans
from sklearn.metrics import silhouette_score

st.set_page_config(page_title="Retail ML Insights", layout="wide")


@st.cache_data
def generate_sample_data(n_orders=400, seed=42):
    """Generates realistic retail transaction data with intentional product bundles."""
    rng = np.random.default_rng(seed)
    products = {
        "Notebook": 60, "Gel Pen Pack": 40, "Highlighter Set": 80,
        "Gift Wrap Paper": 30, "Greeting Card": 50, "Ribbon Roll": 25,
        "Keychain": 70, "Water Bottle": 250, "Lunch Box": 300,
        "Desk Organizer": 350, "Sticky Notes": 45, "Gift Bag": 40
    }
    bundles = [
        ["Notebook", "Gel Pen Pack", "Highlighter Set"],
        ["Gift Wrap Paper", "Greeting Card", "Ribbon Roll", "Gift Bag"],
        ["Water Bottle", "Lunch Box"],
        ["Desk Organizer", "Sticky Notes", "Gel Pen Pack"]
    ]
    rows = []
    customer_ids = [f"CUST-{i:03d}" for i in range(1, 81)]

    for order_idx in range(1, n_orders + 1):
        invoice = f"INV-{order_idx:04d}"
        # Create natural customer tiers (VIPs buy more often)
        cust_probs = np.linspace(0.5, 3.0, len(customer_ids))
        cust_probs /= cust_probs.sum()
        cust = rng.choice(customer_ids, p=cust_probs)

        # Pick 1 bundle + 0-2 random extra items
        chosen_items = list(bundles[rng.integers(0, len(bundles))])
        if rng.random() < 0.6:
            extra = rng.choice(list(products.keys()), size=rng.integers(1, 3), replace=False)
            chosen_items = list(set(chosen_items + list(extra)))

        for item in chosen_items:
            qty = int(rng.integers(1, 4))
            rows.append({
                "InvoiceNo": invoice,
                "CustomerID": cust,
                "Item": item,
                "Quantity": qty,
                "UnitPrice": products[item]
            })
    return pd.DataFrame(rows)


# --- Header & Data Loading ---
st.title("Retail Market Basket & Customer Segmentation Engine")
st.caption("Apriori Association Rules + K-Means Customer Clustering")

with st.sidebar:
    st.header("1. Data Source")
    uploaded_file = st.file_uploader(
        "Upload Retail CSV (Optional)",
        type=["csv"],
        help="Required columns: InvoiceNo, CustomerID, Item, Quantity, UnitPrice"
    )

if uploaded_file is not None:
    df = pd.read_csv(uploaded_file)
    required_cols = {"InvoiceNo", "CustomerID", "Item", "Quantity", "UnitPrice"}
    if not required_cols.issubset(df.columns):
        st.error(f"CSV must contain columns: {', '.join(required_cols)}")
        st.stop()
else:
    df = generate_sample_data()

df["TotalPrice"] = df["Quantity"] * df["UnitPrice"]

# Top KPI Row
k1, k2, k3, k4 = st.columns(4)
k1.metric("Total Orders", df["InvoiceNo"].nunique())
k2.metric("Unique Customers", df["CustomerID"].nunique())
k3.metric("Unique Products", df["Item"].nunique())
k4.metric("Total Revenue", f"₹{df['TotalPrice'].sum():,.0f}")

tab1, tab2, tab3 = st.tabs([
    "Market Basket (Apriori)",
    "Customer Segmentation (K-Means)",
    "Raw Data Preview"
])

# --- TAB 1: MARKET BASKET ANALYSIS ---
with tab1:
    st.subheader("Frequently Bought Together (Apriori Algorithm)")
    c1, c2 = st.columns(2)
    min_support = c1.slider("Minimum Support", 0.02, 0.40, 0.08, 0.02)
    min_lift = c2.slider("Minimum Lift", 1.0, 3.0, 1.2, 0.1)

    # One-hot encode transactions (True/False matrix)
    basket = (
        df.groupby(["InvoiceNo", "Item"])["Quantity"]
        .sum()
        .unstack()
        .fillna(0)
        .gt(0)
    )

    frequent_itemsets = apriori(basket, min_support=min_support, use_colnames=True)

    if frequent_itemsets.empty:
        st.warning("No frequent itemsets found. Try lowering Minimum Support.")
    else:
        rules = association_rules(frequent_itemsets, metric="lift", min_threshold=min_lift)
        if rules.empty:
            st.warning("No association rules met the Lift threshold. Try lowering Minimum Lift.")
        else:
            rules["If Customer Buys"] = rules["antecedents"].apply(lambda x: ", ".join(sorted(x)))
            rules["They Also Buy"] = rules["consequents"].apply(lambda x: ", ".join(sorted(x)))
            display_rules = rules[[
                "If Customer Buys", "They Also Buy", "support", "confidence", "lift"
            ]].sort_values(by="lift", ascending=False).round(3)

            st.dataframe(display_rules, width="stretch", hide_index=True)

    # Top 10 Products Chart
    st.subheader("Top 10 Most Purchased Items")
    top_items = df.groupby("Item")["Quantity"].sum().sort_values(ascending=False).head(10)
    fig1, ax1 = plt.subplots(figsize=(8, 4))
    top_items.sort_values().plot(kind="barh", ax=ax1, color="#4C78A8")
    ax1.set_xlabel("Total Quantity Sold")
    ax1.set_ylabel("")
    st.pyplot(fig1)

# --- TAB 2: CUSTOMER SEGMENTATION ---
with tab2:
    st.subheader("Customer Clustering (Frequency vs. Total Spend)")
    k_clusters = st.slider("Number of Customer Segments (K)", 2, 6, 3)

    # Build Customer-level RFM features (Frequency & Monetary)
    cust_df = df.groupby("CustomerID").agg(
        OrderFrequency=("InvoiceNo", "nunique"),
        TotalSpend=("TotalPrice", "sum"),
        TotalItems=("Quantity", "sum")
    ).reset_index()

    scaler = StandardScaler()
    X_scaled = scaler.fit_transform(cust_df[["OrderFrequency", "TotalSpend"]])

    kmeans = KMeans(n_clusters=k_clusters, random_state=42, n_init=10)
    cust_df["Cluster"] = kmeans.fit_predict(X_scaled)
    sil_score = silhouette_score(X_scaled, cust_df["Cluster"])

    st.info(f"**Silhouette Score:** `{sil_score:.3f}` (Closer to 1.0 indicates better-separated customer segments)")

    col_chart, col_table = st.columns([3, 2])

    with col_chart:
        fig2, ax2 = plt.subplots(figsize=(7, 4.5))
        scatter = ax2.scatter(
            cust_df["OrderFrequency"],
            cust_df["TotalSpend"],
            c=cust_df["Cluster"],
            cmap="viridis",
            s=70,
            alpha=0.85,
            edgecolors="k"
        )
        ax2.set_title("Customer Segments")
        ax2.set_xlabel("Order Frequency (Number of Orders)")
        ax2.set_ylabel("Total Spend (₹)")
        legend = ax2.legend(*scatter.legend_elements(), title="Cluster")
        ax2.add_artist(legend)
        st.pyplot(fig2)

    with col_table:
        st.markdown("**Segment Averages**")
        summary = cust_df.groupby("Cluster").agg(
            Customers=("CustomerID", "count"),
            Avg_Orders=("OrderFrequency", "mean"),
            Avg_Spend=("TotalSpend", "mean")
        ).round(1).reset_index()
        st.dataframe(summary, width="stretch", hide_index=True)

# --- TAB 3: RAW DATA ---
with tab3:
    st.dataframe(df.head(100), width="stretch", hide_index=True)

