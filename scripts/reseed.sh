#!/bin/bash
set -e
cd /home/z/my-project
python3 scripts/seed2_part1.py
python3 scripts/seed2_part2.py
python3 scripts/seed2_part3.py
python3 scripts/seed2_part4.py
python3 scripts/seed2_part5.py
[ -f scripts/seed2_part6.py ] && python3 scripts/seed2_part6.py
echo "=== RESEED COMPLETE ==="
