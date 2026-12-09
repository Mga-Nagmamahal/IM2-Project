export function formatCurrency(value) {
  if (value === null || value === undefined || value === '') {
    return '—';
  }
  const num = Number(value);
  if (!Number.isFinite(num)) {
    return '—';
  }
  return `PHP ${num.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  })}`;
}

export function formatInteger(value) {
  if (value === null || value === undefined || value === '') {
    return '—';
  }
  const num = Number(value);
  if (!Number.isFinite(num)) {
    return '—';
  }
  return Math.round(num).toLocaleString('en-US');
}

export function formatNumber(
  value,
  { minimumFractionDigits = 0, maximumFractionDigits = 2 } = {}
) {
  if (value === null || value === undefined || value === '') {
    return '—';
  }
  const num = Number(value);
  if (!Number.isFinite(num)) {
    return '—';
  }
  return num.toLocaleString('en-US', {
    minimumFractionDigits,
    maximumFractionDigits,
  });
}

export function escapeCsvCell(value) {
  if (value === null || value === undefined) {
    return '';
  }
  const str = String(value);
  if (/[",\n\r]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

export function buildCsvContent(headers, rows) {
  const headerLine = headers.map(escapeCsvCell).join(',');
  const dataLines = rows.map((row) => row.map(escapeCsvCell).join(','));
  return [headerLine, ...dataLines].join('\n');
}

export function downloadCsv(filename, headers, rows) {
  const csvContent = buildCsvContent(headers, rows);
  if (
    typeof document === 'undefined' ||
    typeof Blob === 'undefined' ||
    typeof URL === 'undefined' ||
    typeof URL.createObjectURL !== 'function'
  ) {
    return csvContent;
  }

  const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = objectUrl;
  link.setAttribute('download', filename);
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);

  if (typeof URL.revokeObjectURL === 'function') {
    URL.revokeObjectURL(objectUrl);
  }

  return csvContent;
}

function compareValues(aVal, bVal, isNumeric) {
  const aMissing = aVal === null || aVal === undefined || aVal === '';
  const bMissing = bVal === null || bVal === undefined || bVal === '';
  if (aMissing && bMissing) {
    return 0;
  }
  if (aMissing) {
    return -1;
  }
  if (bMissing) {
    return 1;
  }
  if (isNumeric) {
    return Number(aVal) - Number(bVal);
  }
  return String(aVal).localeCompare(String(bVal), undefined, {
    sensitivity: 'base',
  });
}

export function sortReportRows(
  rows,
  { sortBy, ascending, tieBreaker, numericColumns = new Set() }
) {
  const isNumeric = numericColumns.has(sortBy);
  return [...rows].sort((a, b) => {
    const primary = compareValues(a?.[sortBy], b?.[sortBy], isNumeric);
    if (primary !== 0) {
      return ascending ? primary : -primary;
    }
    if (tieBreaker && sortBy !== tieBreaker) {
      return compareValues(a?.[tieBreaker], b?.[tieBreaker], false);
    }
    return 0;
  });
}
