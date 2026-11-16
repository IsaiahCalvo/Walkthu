"""Writes the parts list and the wiring table from design.py. Usage: bom.py [out-dir]   (default: the board folder)
Prices are rough single-unit guesses, not quotes. LCSC numbers are 'likely; confirm'."""
import csv, collections, os, sys
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import design
OUT = sys.argv[1] if len(sys.argv) > 1 else os.path.join(os.path.dirname(os.path.abspath(__file__)), "..")
V02_PARTS_USD = 16.26     # same price guesses applied to the v0.2 parts list
price = {"HRO TYPE-C-31-M-12": 0.20, "ST USBLC6-2SC6": 0.15, "TI BQ24072RGTR": 1.60, "0603 orange LED": 0.02, "0603 green LED": 0.02,
         "JST SM03B-SRSS-TB": 0.15, "ADI MAX17048G+T10": 1.80, "Torex XC6220B331MR-G": 0.40, "C&K PCM12SMTR": 0.45,
         "Espressif ESP32-S3-WROOM-1-N16R8": 4.80, "Epson FC-135 32.768 kHz 12.5 pF": 0.15, "C&K PTS810SJM250SMTRLFS": 0.20,
         "E-Switch TL3342F160QG": 0.25, "TDK ICM-42688-P": 3.20, "ST LSM6DSV16XTR": 3.20, "MEMSIC MMC5983MA": 3.00, "ST LPS22DFTR": 2.40,
         "Sensirion SHT40-AD1B-R2": 1.50, "Lite-On LTR-303ALS-01": 0.60, "TDK InvenSense ICS-43434": 1.60, "AOS AO3401A": 0.03,
         "AOS AO3400A": 0.03, "BAT54WS Schottky 30 V 0.2 A": 0.03, "B5819WS Schottky 40 V 1 A": 0.03,
         "8 mm coin vibration motor, 3 V, 2.0-2.7 mm thick, wire leads": 1.00}
lcsc = {"Espressif ESP32-S3-WROOM-1-N16R8": "C2913202", "ST USBLC6-2SC6": "C7519", "HRO TYPE-C-31-M-12": "C165948",
        "TI BQ24072RGTR": "C140288", "ADI MAX17048G+T10": "C2682616", "Torex XC6220B331MR-G": "C86534",
        "Epson FC-135 32.768 kHz 12.5 pF": "C32346", "JST SM03B-SRSS-TB": "C160403", "C&K PCM12SMTR": "C221841",
        "TDK ICM-42688-P": "C1850418", "ST LSM6DSV16XTR": "C5267406", "MEMSIC MMC5983MA": "C404329",
        "Sensirion SHT40-AD1B-R2": "C2909890", "Lite-On LTR-303ALS-01": "C364577", "AOS AO3401A": "C15127", "AOS AO3400A": "C20917"}
g = collections.OrderedDict()
for ref, p in design.P.items():
    if not p["mpn"] or ref.startswith("H"): continue
    k = (p["value"], p["fp"], p["mpn"], p["fit"]); g.setdefault(k, []).append((ref, p["desc"]))
rows = []; base = extra = 0.0
for (val, fp, mpn, fit), refs in g.items():
    u = price.get(mpn, 0.01 if mpn[:2] in ("04", "06") else 0.0)
    if fit == "all" or fit == "hand-fit": base += u * len(refs)
    elif fit != "DNP": extra += u * len(refs)
    rows.append([val, ",".join(r for r, _ in refs), fp.split(":")[1] if fp else "(wire leads)", mpn, len(refs), f"{u:.2f}".rstrip("0").rstrip(".") if u else "0",
                 lcsc.get(mpn, ""), {"all": "yes", "DNP": "no (footprint only)", "hand-fit": "yes, by hand"}.get(fit, fit), refs[0][1]])
with open(os.path.join(OUT, "wt1-bom.csv"), "w", newline="") as f:
    w = csv.writer(f); w.writerow(["Comment", "Designator", "Footprint", "Part", "Qty", "Approx unit USD", "LCSC (likely; confirm)", "Fitted", "What it does"])
    w.writerows(rows)
nets = collections.defaultdict(list)
for ref, p in design.P.items():
    for pad, n in p["pads"].items(): nets[n].append(f"{ref}.{pad}")
with open(os.path.join(OUT, "wt1-wiring.csv"), "w", newline="") as f:
    w = csv.writer(f); w.writerow(["Connection", "Pins (part.pin)"])
    for n in sorted(nets): w.writerow([n, " ".join(sorted(nets[n]))])
print(f"parts per board: ${base:.2f} (boards 1-3), ${base + extra:.2f} (boards 4-5 with the second motion sensor); v0.2 was ${V02_PARTS_USD:.2f}; "
      f"change +${base - V02_PARTS_USD:.2f} / +${base + extra - V02_PARTS_USD:.2f}. {len(rows)} lines, {len(nets)} nets. Cell and case not included.")
