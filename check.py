import pandas as pd

m = pd.read_csv("Data/raw/mcp/charting-m-matches.csv")
w = pd.read_csv("Data/raw/mcp/charting-w-matches.csv")
h = pd.read_csv("Data/raw/hawkeye/misc/catalogue_all_matches_available.csv")
a = pd.read_csv("Data/raw/sackmann/atp/atp_matches_2025.csv")

print("MCP 男子场次:", len(m))
print("MCP 女子场次:", len(w))
print("Hawk-Eye 场次:", len(h))
print("2025 ATP 比赛:", len(a), "有排名:", round(a.winner_rank.notna().mean(), 2))