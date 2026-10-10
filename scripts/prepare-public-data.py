"""Read-only UCI workbook adaptation; raw downloads stay outside version control.
Run with the bundled Python (openpyxl). No customer identifiers are exported.
"""
import csv
import hashlib
import json
from collections import Counter
from decimal import Decimal, ROUND_HALF_UP
from pathlib import Path
import openpyxl

root = Path(__file__).resolve().parents[1]
source = root / '.local/datasets/online-retail/Online Retail.xlsx'
output = root / 'tests/datasets/public'
output.mkdir(parents=True, exist_ok=True)
book = openpyxl.load_workbook(source, read_only=True, data_only=True)
sheet = book.active
assert sheet is not None
rows = sheet.iter_rows(values_only=True)
assert list(next(rows))[:6] == ['InvoiceNo', 'StockCode', 'Description', 'Quantity', 'InvoiceDate', 'UnitPrice']
counts = Counter()
selected = []
# 1,800 regular rows plus cancellations, zero values and fractional-penny
# anomalies from across the full workbook, preserving source row numbers.
quotas = {'regular': 1800, 'cancellation': 150, 'zero': 40, 'fractional_penny': 10}
chosen = Counter()
for excel_row, row in enumerate(rows, 2):
    invoice, stock, description, quantity, date, price, *_ = row
    counts['total_rows'] += 1
    amount = Decimal(str(quantity)) * Decimal(str(price))
    rounded = amount.quantize(Decimal('.01'), rounding=ROUND_HALF_UP)
    category = 'fractional_penny' if amount != rounded else 'zero' if amount == 0 else 'cancellation' if str(invoice).upper().startswith('C') or amount < 0 else 'regular'
    counts[category] += 1
    if chosen[category] >= quotas[category]:
        continue
    chosen[category] += 1
    # Reference is the actual invoice + actual stock code + source row to retain
    # line-level identity. The appended row is a testing adaptation, not a bank ID.
    selected.append({'date': date.date().isoformat(), 'reference': f'{invoice}-{stock}-R{excel_row}', 'counterparty': 'UCI anonymous retailer', 'amount': str(rounded), 'currency': 'GBP'})
with (output / 'uci-retail-ledger.csv').open('w', newline='', encoding='utf-8') as file:
    writer = csv.DictWriter(file, fieldnames=['date', 'reference', 'counterparty', 'amount', 'currency'])
    writer.writeheader()
    writer.writerows(selected)
manifest = {
    'source': 'https://archive.ics.uci.edu/dataset/352/online+retail',
    'download': 'https://archive.ics.uci.edu/static/public/352/online%2Bretail.zip',
    'citation': 'Chen, D. (2015). Online Retail. UCI Machine Learning Repository. DOI 10.24432/C5BW33',
    'license': 'CC BY 4.0',
    'source_sha256': hashlib.sha256(source.read_bytes()).hexdigest(),
    'source_counts': dict(counts), 'sample_counts': dict(chosen), 'sample_rows': len(selected),
    'adaptation': 'Quantity × UnitPrice in GBP, decimal arithmetic, HALF_UP to pennies; date reduced to ISO day; actual invoice and stock identifiers plus original Excel row; CustomerID and description excluded.',
    'limitations': 'No genuine bank counterpart or fraud ground truth exists. Bank counterparts and injected defects in tests are generated. Results measure deterministic fixture behavior, not real-world matching accuracy.',
    'sample_sha256': hashlib.sha256((output / 'uci-retail-ledger.csv').read_bytes()).hexdigest(),
}
(output / 'uci-retail-provenance.json').write_text(json.dumps(manifest, indent=2)+'\n', encoding='utf-8')
print(json.dumps(manifest, indent=2))
