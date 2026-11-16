import sys,pcbnew
b=pcbnew.LoadBoard(sys.argv[1])
for f in b.GetFootprints():
    cy=f.GetCourtyard(pcbnew.F_CrtYd if not f.IsFlipped() else pcbnew.B_CrtYd)
    bb=f.GetBoundingBox(False,False)
    try:
        cb=cy.BBox(); s=f"crt x{pcbnew.ToMM(cb.GetLeft()):.1f}-{pcbnew.ToMM(cb.GetRight()):.1f} y{pcbnew.ToMM(cb.GetTop()):.1f}-{pcbnew.ToMM(cb.GetBottom()):.1f}"
    except Exception as e: s='nocrt'
    print(f.GetReference(), s)
