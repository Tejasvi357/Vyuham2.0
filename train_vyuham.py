"""
Vyuham — 3-Signal Fraud & Money Mule Detection Training & Evaluation Pipeline
Project: PS-FIN-03 | Team Athena (COC-140)
Aligned with RBI Amendment Directions on Suspected Money Mule Accounts (RBI/2026-27/311–316).
"""

from __future__ import annotations

import hashlib
import hmac
import json
import pickle
import time
from collections import defaultdict
from datetime import datetime, timedelta
from pathlib import Path
from typing import Any, Dict, List, Tuple

import networkx as nx
import numpy as np
import pandas as pd
from sklearn.ensemble import IsolationForest, RandomForestClassifier
from sklearn.metrics import accuracy_score, confusion_matrix, f1_score, precision_score, recall_score
from sklearn.model_selection import train_test_split
from sklearn.preprocessing import StandardScaler

HMAC_SALT = b"vyuham-ps-fin-03-athena-coc-140-salt"

PIN_POLICE_DIRECTORY: Dict[str, Dict[str, str]] = {
    "600042": {
        "city": "Chennai",
        "state": "Tamil Nadu",
        "police_station": "Velachery J-7 Police Station",
        "cyber_cell": "Chennai South Cyber Crime Wing (CCB)",
        "station_code": "TN-CHN-J7-600042",
    },
    "600020": {
        "city": "Chennai",
        "state": "Tamil Nadu",
        "police_station": "Adyar J-2 Police Station",
        "cyber_cell": "Chennai South Cyber Crime Wing (CCB)",
        "station_code": "TN-CHN-J2-600020",
    },
    "560034": {
        "city": "Bengaluru",
        "state": "Karnataka",
        "police_station": "Koramangala Law & Order Police Station",
        "cyber_cell": "South East CEN Crime Police Station, Bengaluru",
        "station_code": "KA-BLR-KRM-560034",
    },
    "560001": {
        "city": "Bengaluru",
        "state": "Karnataka",
        "police_station": "Cubbon Park Police Station",
        "cyber_cell": "Central CEN Crime Police Station, Bengaluru",
        "station_code": "KA-BLR-CPK-560001",
    },
    "400051": {
        "city": "Mumbai",
        "state": "Maharashtra",
        "police_station": "Bandra Kurla Complex (BKC) Police Station",
        "cyber_cell": "West Region Cyber Police Station, BKC Mumbai",
        "station_code": "MH-MUM-BKC-400051",
    },
    "110001": {
        "city": "New Delhi",
        "state": "Delhi",
        "police_station": "Parliament Street Police Station",
        "cyber_cell": "IFSO Special Cell Cyber Crime Unit, New Delhi",
        "station_code": "DL-ND-PST-110001",
    },
    "500081": {
        "city": "Hyderabad",
        "state": "Telangana",
        "police_station": "Madhapur Police Station",
        "cyber_cell": "Cyberabad Cyber Crime Police Station",
        "station_code": "TG-CYB-MDP-500081",
    },
}


def hmac_hash(kind: str, raw_value: str) -> str:
    """Salted HMAC-SHA256 blind hash (never store raw device IDs or IP addresses)."""
    digest = hmac.new(HMAC_SALT, f"{kind}:{raw_value}".encode("utf-8"), hashlib.sha256).hexdigest()
    return f"{kind.upper()}-HMAC-{digest[:16]}"


def generate_transactions_from_accounts(acc_df: pd.DataFrame, seed: int = 42) -> pd.DataFrame:
    """
    Generate ~8,900 synthetic Indian payment transactions over the existing 150 accounts:
      - CLEAN_BASELINE (5,600)
      - INNOCENT_SPLIT (1,100)
      - IDENTITY_THEFT (440)
      - COORDINATED_TXN (440)
      - ACCOUNT_TAKEOVER (420)
      - FAKE_MERCHANT (440)
      - MONEY_LAUNDERING / split-hop smurfing (460)
    """
    rng = np.random.default_rng(seed)
    acc_map = acc_df.set_index("account_id").to_dict(orient="index")

    clean_ids = acc_df[acc_df["role"] == "clean"]["account_id"].tolist()
    id_theft_accs = acc_df[acc_df["role"] == "identity_theft_mule"]["account_id"].tolist()
    ring_accs = acc_df[acc_df["role"] == "coordinated_ring"]["account_id"].tolist()
    ato_exits = acc_df[acc_df["role"] == "ato_exit"]["account_id"].tolist()
    fake_merchants = acc_df[acc_df["role"] == "fake_merchant"]["account_id"].tolist()
    smurf_accs = acc_df[acc_df["role"] == "smurf_sink"]["account_id"].tolist()

    base_dt = datetime(2026, 12, 4, 8, 0, 0)
    txs: List[Dict[str, Any]] = []
    seq = 10000

    def add_tx(
        src: str,
        dst: str,
        amount: float,
        hour_ist: int,
        dwell_sec: int,
        channel: str,
        dev_hash: str,
        ip_hash: str,
        typology: str,
        is_fraud: int,
        is_tainted: int,
        minute_offset: int,
    ) -> None:
        nonlocal seq
        seq += 1
        ts = (base_dt + timedelta(minutes=minute_offset)).isoformat() + "+05:30"
        txs.append(
            {
                "tx_id": f"TXN-{seq}",
                "source": src,
                "target": dst,
                "amount": round(float(amount), 2),
                "hour_ist": int(hour_ist),
                "dwell_time_sec": int(dwell_sec),
                "channel": channel,
                "device_hash": dev_hash,
                "ip_hash": ip_hash,
                "typology": typology,
                "is_fraud": int(is_fraud),
                "is_tainted": int(is_tainted),
                "timestamp": ts,
            }
        )

    # 1. CLEAN_BASELINE (5,600 txns): realistic everyday salaries, rent, groceries, bills, P2P
    for k in range(5600):
        src = clean_ids[k % len(clean_ids)]
        dst = clean_ids[(k * 11 + int(rng.integers(1, 17))) % len(clean_ids)]
        if src == dst:
            dst = clean_ids[(k + 1) % len(clean_ids)]
        meta = acc_map[src]

        # Occasional legitimate larger rent/EMI or late-evening food order on home device
        if k % 25 == 0:
            amt = max(500.0, rng.uniform(18000, 42000))  # Rent / EMI
            hr = int(rng.choice([10, 11, 12, 18, 20]))
            dwell = int(rng.integers(14400, 86400))
        elif k % 40 == 0:
            amt = max(180.0, rng.normal(meta["ewma_baseline_amt"] * 0.4, meta["ewma_baseline_std"] * 0.4))
            hr = int(rng.choice([23, 0]))  # Late-night food/cab on trusted home device
            dwell = int(rng.integers(7200, 54000))
        else:
            amt = max(120.0, rng.normal(meta["ewma_baseline_amt"], meta["ewma_baseline_std"] * 0.75))
            hr = int(rng.choice([8, 9, 10, 11, 12, 13, 14, 15, 16, 17, 18, 19, 20, 21, 22]))
            dwell = int(rng.integers(2400, 86400))

        add_tx(
            src,
            dst,
            amt,
            hr,
            dwell,
            str(rng.choice(["UPI", "UPI", "IMPS", "NEFT"])),
            meta["home_device_hash"],
            meta["home_ip_hash"],
            "CLEAN_BASELINE",
            0,
            0,
            k,
        )

    # 2. INNOCENT_SPLIT (1,100 txns): 275 group dinner / weekend trip / flatshare bill splits (4 legs each)
    for g in range(275):
        collector = clean_ids[(g * 3) % len(clean_ids)]
        for offset in range(1, 5):
            fr = clean_ids[(g * 3 + offset * 5) % len(clean_ids)]
            if fr == collector:
                fr = clean_ids[(g + offset + 7) % len(clean_ids)]
            meta = acc_map[fr]
            add_tx(
                fr,
                collector,
                rng.uniform(450, 6200),
                int(rng.choice([13, 14, 19, 20, 21, 22])),
                int(rng.integers(3600, 48000)),
                "UPI",
                meta["home_device_hash"],
                meta["home_ip_hash"],
                "INNOCENT_SPLIT",
                0,
                0,
                6000 + g * 5 + offset,
            )

    # 3. Typology 1: IDENTITY_THEFT (440 txns) - MIN_KYC accounts sharing burner emulators/IPs + high velocity
    shared_id_devs = [hmac_hash("DEV", f"stolen-kyc-emulator-{j}") for j in range(2)]
    shared_id_ips = [hmac_hash("IP", f"185.220.101.{70 + j}") for j in range(2)]
    for k in range(440):
        victim = clean_ids[(k * 3) % len(clean_ids)]
        mule = id_theft_accs[k % len(id_theft_accs)]
        next_mule = id_theft_accs[(k + 1) % len(id_theft_accs)]
        src = victim if k % 2 == 0 else mule
        dst = mule if k % 2 == 0 else next_mule
        add_tx(
            src,
            dst,
            rng.uniform(28000, 155000),
            int(rng.choice([0, 1, 22, 23])),
            int(rng.integers(20, 115)),
            "IMPS" if k % 3 != 0 else "UPI",
            shared_id_devs[k % 2],
            shared_id_ips[k % 2],
            "IDENTITY_THEFT",
            1,
            1,
            8000 + k,
        )

    # 4. Typology 2: COORDINATED_TXN (440 txns) - 110 synchronized 4-hop mule rings with < 90s dwell
    ring_devs = [hmac_hash("DEV", f"coord-ring-bot-farm-{j}") for j in range(2)]
    ring_ips = [hmac_hash("IP", f"91.132.147.{10 + j}") for j in range(2)]
    for c in range(110):
        victim = clean_ids[(c * 5) % len(clean_ids)]
        h1, h2, h3, sink = (
            ring_accs[c % 2],
            ring_accs[2 + (c % 2)],
            ring_accs[4],
            ring_accs[5],
        )
        amt = float(rng.uniform(75000, 225000))
        hr = int(rng.choice([23, 0, 1, 2]))
        dev = ring_devs[c % 2]
        ip = ring_ips[c % 2]
        add_tx(victim, h1, amt, hr, int(rng.integers(18, 70)), "IMPS", dev, ip, "COORDINATED_TXN", 1, 1, 9000 + c * 4)
        add_tx(h1, h2, amt * 0.97, hr, int(rng.integers(15, 58)), "IMPS", dev, ip, "COORDINATED_TXN", 1, 1, 9001 + c * 4)
        add_tx(h2, h3, amt * 0.94, hr, int(rng.integers(15, 55)), "WALLET", dev, ip, "COORDINATED_TXN", 1, 1, 9002 + c * 4)
        add_tx(h3, sink, amt * 0.91, hr, int(rng.integers(18, 62)), "WALLET", dev, ip, "COORDINATED_TXN", 1, 1, 9003 + c * 4)

    # 5. Typology 3: ACCOUNT_TAKEOVER (420 txns) - 1–4 AM IST, 8x–16x ticket size, unrecognized device/IP
    for k in range(420):
        victim = clean_ids[(k * 7) % len(clean_ids)]
        meta = acc_map[victim]
        exit_node = ato_exits[k % len(ato_exits)]
        ato_dev = hmac_hash("DEV", f"ato-rooted-device-{k % 6}")
        ato_ip = hmac_hash("IP", f"45.134.212.{10 + (k % 6)}")
        amt = meta["ewma_baseline_amt"] * rng.uniform(8.0, 16.5)
        add_tx(
            victim,
            exit_node,
            amt,
            int(rng.choice([1, 2, 3, 4])),
            int(rng.integers(12, 80)),
            "WALLET" if k % 2 == 0 else "PG",
            ato_dev,
            ato_ip,
            "ACCOUNT_TAKEOVER",
            1,
            1,
            10000 + k,
        )

    # 6. Typology 4: FAKE_MERCHANT (440 txns) - 220 PG checkouts + 220 immediate shell sweeps
    shell_devs = [hmac_hash("DEV", f"fake-pos-gateway-{j}") for j in range(2)]
    shell_ips = [hmac_hash("IP", f"103.88.141.{200 + j}") for j in range(2)]
    for k in range(220):
        victim = clean_ids[(k * 2) % len(clean_ids)]
        fm = fake_merchants[k % 4]
        sweep_mule = fake_merchants[4 + (k % 2)]
        amt = float(rng.uniform(26000, 49500))
        dev = shell_devs[k % 2]
        ip = shell_ips[k % 2]
        add_tx(victim, fm, amt, int(rng.choice([14, 15, 22, 23])), int(rng.integers(40, 115)), "PG", dev, ip, "FAKE_MERCHANT", 1, 1, 11000 + k * 2)
        add_tx(fm, sweep_mule, amt * 0.96, int(rng.choice([15, 23])), int(rng.integers(18, 75)), "IMPS", dev, ip, "FAKE_MERCHANT", 1, 1, 11001 + k * 2)

    # 7. Typology 5: MONEY_LAUNDERING / Split-Hop Smurfing (460 txns) - 230 sub-₹50k pairs converging at sink
    smurf_nodes = smurf_accs[:-1]
    smurf_sink = smurf_accs[-1]
    smurf_devs = [hmac_hash("DEV", f"smurf-structuring-script-{j}") for j in range(2)]
    smurf_ips = [hmac_hash("IP", f"194.26.135.{80 + j}") for j in range(2)]
    for k in range(230):
        src = clean_ids[(k * 4) % len(clean_ids)]
        node = smurf_nodes[k % len(smurf_nodes)]
        amt = float(rng.uniform(41500, 49850))  # Structuring just under ₹50,000 reporting limit
        hr = int(rng.choice([0, 1, 2, 23]))
        dev = smurf_devs[k % 2]
        ip = smurf_ips[k % 2]
        add_tx(src, node, amt, hr, int(rng.integers(22, 85)), "UPI", dev, ip, "MONEY_LAUNDERING", 1, 1, 12000 + k * 2)
        add_tx(node, smurf_sink, amt * 0.99, hr, int(rng.integers(16, 65)), "IMPS", dev, ip, "MONEY_LAUNDERING", 1, 1, 12001 + k * 2)

    tx_df = pd.DataFrame(txs)
    return tx_df


def engineer_features(acc_df: pd.DataFrame, tx_df: pd.DataFrame) -> Tuple[pd.DataFrame, List[str]]:
    """Compute 3-signal behavioral, anomaly/smurfing, and NetworkX graph features."""
    acc_map = acc_df.set_index("account_id").to_dict(orient="index")

    G = nx.DiGraph()
    dev_to_accounts: Dict[str, set] = defaultdict(set)
    ip_to_accounts: Dict[str, set] = defaultdict(set)

    for _, row in tx_df.iterrows():
        G.add_edge(row["source"], row["target"], amount=row["amount"])
        dev_to_accounts[row["device_hash"]].add(row["source"])
        ip_to_accounts[row["ip_hash"]].add(row["source"])

    for _, acc in acc_df.iterrows():
        dev_to_accounts[acc["home_device_hash"]].add(acc["account_id"])
        ip_to_accounts[acc["home_ip_hash"]].add(acc["account_id"])

    in_deg = dict(G.in_degree())
    out_deg = dict(G.out_degree())
    pagerank = nx.pagerank(G, alpha=0.85)

    # Sub-₹50k convergence count per target for split-hop smurfing detection
    micro_inflow_cnt: Dict[str, int] = defaultdict(int)
    for _, row in tx_df.iterrows():
        if 15000.0 <= row["amount"] < 50000.0 and row["dwell_time_sec"] <= 180:
            micro_inflow_cnt[row["target"]] += 1

    feat_rows: List[Dict[str, Any]] = []
    for _, row in tx_df.iterrows():
        src_meta = acc_map[row["source"]]
        dst_meta = acc_map[row["target"]]

        ewma_mean = max(src_meta["ewma_baseline_amt"], 1000.0)
        ewma_std = max(src_meta["ewma_baseline_std"], 500.0)

        # Signal 1: Behavioral amount ratios & off-hour flag
        amount_ratio = float(row["amount"] / ewma_mean)
        amount_z = float((row["amount"] - ewma_mean) / ewma_std)
        is_off_hour = 1 if (row["hour_ist"] <= 5 or row["hour_ist"] >= 23) else 0

        # Signal 2: Pass-through dwell time & smurfing flags
        dwell_sec = float(row["dwell_time_sec"])
        rapid_passthrough = 1 if dwell_sec <= 120 else 0
        smurf_micro_flag = 1 if (15000.0 <= row["amount"] < 50000.0 and micro_inflow_cnt[row["target"]] >= 3) else 0

        # Signal 3: NetworkX graph + salted HMAC-SHA256 device/IP features
        shared_dev_cnt = len(dev_to_accounts[row["device_hash"]])
        shared_ip_cnt = len(ip_to_accounts[row["ip_hash"]])
        new_device_flag = 1 if row["device_hash"] != src_meta["home_device_hash"] else 0
        src_out = out_deg.get(row["source"], 0)
        dst_in = in_deg.get(row["target"], 0)
        fan_asymmetry = abs(dst_in - out_deg.get(row["target"], 0))
        dst_pagerank = float(pagerank.get(row["target"], 0.0)) * 1000.0
        min_kyc_age_risk = 1 if (dst_meta["kyc_tier"] == "MIN_KYC" or dst_meta["account_age_days"] < 60) else 0

        feat_rows.append(
            {
                "amount_ratio": round(amount_ratio, 4),
                "amount_z": round(amount_z, 4),
                "is_off_hour": is_off_hour,
                "dwell_time_sec": dwell_sec,
                "rapid_passthrough": rapid_passthrough,
                "smurf_micro_flag": smurf_micro_flag,
                "shared_device_accounts": shared_dev_cnt,
                "shared_ip_accounts": shared_ip_cnt,
                "new_device_flag": new_device_flag,
                "src_out_degree": src_out,
                "dst_in_degree": dst_in,
                "fan_asymmetry": fan_asymmetry,
                "dst_pagerank_x1k": round(dst_pagerank, 4),
                "min_kyc_age_risk": min_kyc_age_risk,
            }
        )

    feat_df = pd.DataFrame(feat_rows)
    feature_cols = list(feat_df.columns)
    base_df = tx_df.drop(columns=[c for c in feature_cols if c in tx_df.columns]).reset_index(drop=True)
    enriched_tx_df = pd.concat([base_df, feat_df], axis=1)
    return enriched_tx_df, feature_cols


def compute_clean_cashflow_preserved_pct(acc_df: pd.DataFrame, tx_df: pd.DataFrame, preds: np.ndarray) -> float:
    """Compute clean customer cashflow preserved (%) under RBI LIBR targeted holds."""
    tx_eval = tx_df.copy()
    tx_eval["pred_fraud"] = preds

    clean_accounts = acc_df[acc_df["role"] == "clean"].copy()
    total_clean_cashflow = float(clean_accounts["opening_clean_balance"].sum())
    preserved_cashflow = 0.0

    flagged_inflows_by_acc = (
        tx_eval[tx_eval["pred_fraud"] == 1]
        .groupby("target")["amount"]
        .sum()
        .to_dict()
    )

    for _, acc in clean_accounts.iterrows():
        aid = acc["account_id"]
        clean_bal = float(acc["opening_clean_balance"])
        fp_held = min(clean_bal, float(flagged_inflows_by_acc.get(aid, 0.0)) * 0.15)
        preserved_cashflow += max(0.0, clean_bal - fp_held)

    return round((preserved_cashflow / max(total_clean_cashflow, 1.0)) * 100.0, 2)


def main() -> None:
    out_dir = Path(__file__).resolve().parent
    acc_path = out_dir / "vyuham_accounts.csv"
    if not acc_path.exists():
        raise FileNotFoundError(f"Expected existing accounts file at {acc_path}")

    print("=== Vyuham 3-Signal Training & Evaluation Pipeline (Expanded Dataset) ===")
    acc_df = pd.read_csv(acc_path)
    raw_tx_df = generate_transactions_from_accounts(acc_df, seed=42)
    tx_df, feature_cols = engineer_features(acc_df, raw_tx_df)

    X = tx_df[feature_cols].values
    y = tx_df["is_fraud"].values

    X_train, X_test, y_train, y_test = train_test_split(
        X, y, test_size=0.25, random_state=42, stratify=y
    )

    scaler = StandardScaler()
    X_train_scaled = scaler.fit_transform(X_train)
    X_test_scaled = scaler.transform(X_test)

    X_train_clean = X_train_scaled[y_train == 0]
    iso_forest = IsolationForest(n_estimators=150, contamination=0.05, random_state=42)
    iso_forest.fit(X_train_clean)

    iso_train_feat = (-iso_forest.score_samples(X_train_scaled)).reshape(-1, 1)
    X_train_fused = np.hstack([X_train_scaled, iso_train_feat])

    rf_clf = RandomForestClassifier(
        n_estimators=160,
        max_depth=10,
        class_weight="balanced",
        random_state=42,
    )
    rf_clf.fit(X_train_fused, y_train)

    # Inference latency measurement on test batch
    t0 = time.perf_counter()
    X_eval_scaled = scaler.transform(X_test)
    iso_eval_feat = (-iso_forest.score_samples(X_eval_scaled)).reshape(-1, 1)
    X_eval_fused = np.hstack([X_eval_scaled, iso_eval_feat])
    y_prob = rf_clf.predict_proba(X_eval_fused)[:, 1]
    y_pred = (y_prob >= 0.5).astype(int)
    elapsed_ms = (time.perf_counter() - t0) * 1000.0
    latency_ms_per_tx = round(elapsed_ms / max(len(X_test), 1), 4)

    # Full dataset scoring for CSV output
    X_all_scaled = scaler.transform(X)
    iso_all_feat = (-iso_forest.score_samples(X_all_scaled)).reshape(-1, 1)
    X_all_fused = np.hstack([X_all_scaled, iso_all_feat])
    all_prob = rf_clf.predict_proba(X_all_fused)[:, 1]
    all_pred = (all_prob >= 0.5).astype(int)
    tx_df["risk_score_0_100"] = np.round(all_prob * 100.0, 2)
    tx_df["predicted_fraud"] = all_pred

    tn, fp, fn, tp = confusion_matrix(y_test, y_pred).ravel()
    accuracy = round(float(accuracy_score(y_test, y_pred)) * 100.0, 2)
    precision = round(float(precision_score(y_test, y_pred)) * 100.0, 2)
    recall = round(float(recall_score(y_test, y_pred)) * 100.0, 2)
    f1 = round(float(f1_score(y_test, y_pred)) * 100.0, 2)
    fpr = round(float(fp / max(fp + tn, 1)) * 100.0, 2)
    clean_cashflow_preserved_pct = compute_clean_cashflow_preserved_pct(acc_df, tx_df, all_pred)

    all_feature_names = feature_cols + ["isolation_forest_anomaly_score"]
    feature_importances = {
        name: round(float(imp), 4)
        for name, imp in sorted(
            zip(all_feature_names, rf_clf.feature_importances_),
            key=lambda x: x[1],
            reverse=True,
        )
    }

    typology_counts = {str(k): int(v) for k, v in tx_df["typology"].value_counts().to_dict().items()}
    legit_count = int((tx_df["is_fraud"] == 0).sum())
    fraud_count = int((tx_df["is_fraud"] == 1).sum())

    metrics = {
        "project": "Vyuham (PS-FIN-03 | Team Athena COC-140)",
        "regulatory_alignment": "RBI/2026-27/311–316 (Nov 27, 2026)",
        "dataset_summary": {
            "total_accounts": int(len(acc_df)),
            "total_transactions": int(len(tx_df)),
            "legitimate_transactions": legit_count,
            "fraud_transactions": fraud_count,
            "test_transactions": int(len(y_test)),
            "typology_counts": typology_counts,
        },
        "feature_columns": all_feature_names,
        "feature_importances": feature_importances,
        "confusion_matrix_test": {"tp": int(tp), "fp": int(fp), "tn": int(tn), "fn": int(fn)},
        "Accuracy": accuracy,
        "Precision": precision,
        "Recall": recall,
        "F1-Score": f1,
        "FPR": fpr,
        "latency_ms_per_tx": latency_ms_per_tx,
        "clean_cashflow_preserved_pct": clean_cashflow_preserved_pct,
    }

    # Preserve exact dictionary keys required in vyuham_model.pkl
    model_bundle = {
        "scaler": scaler,
        "isolation_forest": iso_forest,
        "classifier": rf_clf,
        "feature_cols": feature_cols,
        "pin_police_directory": PIN_POLICE_DIRECTORY,
    }
    with open(out_dir / "vyuham_model.pkl", "wb") as f:
        pickle.dump(model_bundle, f)

    tx_df.to_csv(out_dir / "vyuham_transactions.csv", index=False)
    with open(out_dir / "vyuham_metrics.json", "w", encoding="utf-8") as f:
        json.dump(metrics, f, indent=2)

    print(f"Total Transactions : {len(tx_df)}")
    print(f"Legitimate         : {legit_count}")
    print(f"Fraudulent         : {fraud_count}")
    print(f"Typology Breakdown : {typology_counts}")
    print("\n--- Evaluation Metrics (Test Split + LIBR Cashflow) ---")
    print(f"Accuracy                     : {accuracy}%")
    print(f"Precision                    : {precision}%")
    print(f"Recall                       : {recall}%")
    print(f"F1-Score                     : {f1}%")
    print(f"FPR                          : {fpr}%")
    print(f"latency_ms_per_tx            : {latency_ms_per_tx} ms/tx")
    print(f"clean_cashflow_preserved_pct : {clean_cashflow_preserved_pct}%")


if __name__ == "__main__":
    main()
