#!/bin/bash
# Task 57 — persist the school database as a git-tracked compressed snapshot.
# WHY: the sandbox recycle wipes gitignored runtime files (db/school.db, wal,
# shm). The platform preserves TRACKED files, so db/school.db.gz (tracked)
# survives; both services auto-restore from it at boot (see api/lib/db.js and
# analytics/main.py). Run this before every task commit.
set -e
cd /home/z/my-project
python3 - <<'EOF'
import sqlite3, gzip, os, time
SRC = "db/school.db"; DST = "db/school.db.gz"
# consistent backup via the sqlite backup API (works while services are live)
tmp = "db/.school.db.snapshot.tmp"
con = sqlite3.connect(SRC)
bak = sqlite3.connect(tmp)
con.backup(bak)
bak.close(); con.close()
with open(tmp, "rb") as f_in, gzip.open(DST + ".tmp", "wb", compresslevel=6) as f_out:
    while True:
        chunk = f_in.read(1 << 20)
        if not chunk: break
        f_out.write(chunk)
os.unlink(tmp)
os.replace(DST + ".tmp", DST)
print(f"snapshot: {DST} = {os.path.getsize(DST)/1048576:.1f} MB (live db {os.path.getsize(SRC)/1048576:.1f} MB)")
EOF
git add db/school.db.gz
echo "staged db/school.db.gz (auto-restores on recycle)"
