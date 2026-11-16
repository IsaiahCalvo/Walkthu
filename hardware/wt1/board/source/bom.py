import csv, collections, design
old = {r["Part"]: r["Approx unit USD"] for r in csv.DictReader(open("../hw/out/wt1-bom.csv"))}
price = {**old, "TDK InvenSense ICS-43434": "1.60", "JST SM02B-SRSS-TB": "0.12", "0402 2.2k 1%": "0.01"}
lcsc = {"Espressif ESP32-S3-WROOM-1-N16R8": "C2913202", "ST USBLC6-2SC6": "C7519", "HRO TYPE-C-31-M-12": "C165948",
        "Microchip MCP73831T-2ACI/OT": "C424093", "TDK ICM-42688-P": "C1850418", "JST SM02B-SRSS-TB": "C160402",
        "C&K PCM12SMTR": "C221841"}
g = collections.OrderedDict()
for ref, p in design.P.items():
    if not p["mpn"] or ref.startswith("H"): continue
    k = (p["value"], p["fp"], p["mpn"]); g.setdefault(k, []).append((ref, p["desc"]))
rows = []; total = 0
for (val, fp, mpn), refs in g.items():
    u = price.get(mpn, "0.01" if mpn.startswith("04") or mpn.startswith("06") else "0.00")
    if mpn == "test pad": u = "0"
    total += float(u) * len(refs)
    rows.append([val, ",".join(r for r, _ in refs), fp.split(":")[1], mpn, len(refs), u, lcsc.get(mpn, ""), refs[0][1]])
with open("out/wt1-bom.csv", "w", newline="") as f:
    w = csv.writer(f); w.writerow(["Comment", "Designator", "Footprint", "Part", "Qty", "Approx unit USD", "LCSC (likely; confirm)", "What it does"])
    w.writerows(rows)
nets = collections.defaultdict(list)
for ref, p in design.P.items():
    for pad, n in p["pads"].items(): nets[n].append(f"{ref}.{pad}")
with open("out/wt1-wiring.csv", "w", newline="") as f:
    w = csv.writer(f); w.writerow(["Connection", "Pins (part.pin)"])
    for n in sorted(nets): w.writerow([n, " ".join(sorted(nets[n]))])
print(f"parts ${total:.2f}, {len(rows)} lines, {len(nets)} nets")
