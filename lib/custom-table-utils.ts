import {
  BioTableRowSchema,
  CustomTableBlockSchema,
  CustomTableCellSchema,
  MarksTableGroupHeaderSchema,
} from './types';

export function createUid(prefix: string): string {
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

export function createEmptyCell(content = '', isHeader = false): CustomTableCellSchema {
  return {
    id: createUid('cell'),
    content,
    isHeader,
    rowSpan: 1,
    colSpan: 1,
    hidden: false,
    align: isHeader ? 'center' : 'left',
    bold: isHeader,
  };
}

export function createCustomTableGrid(
  rowsCount: number,
  colsCount: number,
  placement: CustomTableBlockSchema['placement'] = 'above-signatures',
  title = ''
): CustomTableBlockSchema {
  const safeRows = Math.max(1, Math.min(20, rowsCount));
  const safeCols = Math.max(1, Math.min(12, colsCount));

  const rows: CustomTableCellSchema[][] = Array.from({ length: safeRows }, (_, rIdx) =>
    Array.from({ length: safeCols }, (__, cIdx) =>
      createEmptyCell(
        rIdx === 0 ? `Column ${cIdx + 1}` : rIdx === 1 && cIdx === 0 ? '{{studentName}}' : '',
        rIdx === 0
      )
    )
  );

  return {
    id: createUid('tbl'),
    title: title || undefined,
    placement,
    rows,
    bordered: true,
    compact: false,
    headerBgColor: '#e2e8f0',
  };
}

export function resetTableMerges(rows: CustomTableCellSchema[][]): CustomTableCellSchema[][] {
  return rows.map((row) =>
    row.map((cell) => ({
      ...cell,
      rowSpan: 1,
      colSpan: 1,
      hidden: false,
    }))
  );
}

export function mergeCellRight(
  rows: CustomTableCellSchema[][],
  rowIdx: number,
  colIdx: number
): CustomTableCellSchema[][] {
  const currentRow = rows[rowIdx];
  if (!currentRow) return rows;
  const cell = currentRow[colIdx];
  if (!cell || cell.hidden) return rows;

  const rSpan = Math.max(1, cell.rowSpan || 1);
  const cSpan = Math.max(1, cell.colSpan || 1);
  const targetColIdx = colIdx + cSpan;
  if (targetColIdx >= currentRow.length) return rows;

  // Verify target right neighbor block has compatible rowSpan and no overlapping hidden merges
  const neighborTop = currentRow[targetColIdx];
  if (!neighborTop || neighborTop.hidden) return rows;
  const neighborRSpan = Math.max(1, neighborTop.rowSpan || 1);
  const neighborCSpan = Math.max(1, neighborTop.colSpan || 1);
  if (neighborRSpan !== rSpan) return rows;

  for (let r = rowIdx; r < rowIdx + rSpan; r++) {
    for (let c = targetColIdx; c < targetColIdx + neighborCSpan; c++) {
      const checkCell = rows[r]?.[c];
      if (!checkCell) return rows;
      if (r === rowIdx && c === targetColIdx) continue;
      if (!checkCell.hidden && (checkCell.rowSpan || 1) > 1) return rows;
    }
  }

  const next = rows.map((r) => r.map((c) => ({ ...c })));
  const combinedContent = [cell.content.trim(), neighborTop.content.trim()]
    .filter(Boolean)
    .join(' ');

  next[rowIdx][colIdx] = {
    ...next[rowIdx][colIdx],
    content: combinedContent,
    colSpan: cSpan + neighborCSpan,
  };

  for (let r = rowIdx; r < rowIdx + rSpan; r++) {
    for (let c = targetColIdx; c < targetColIdx + neighborCSpan; c++) {
      next[r][c] = {
        ...next[r][c],
        hidden: true,
        rowSpan: 1,
        colSpan: 1,
      };
    }
  }
  return next;
}

export function mergeCellDown(
  rows: CustomTableCellSchema[][],
  rowIdx: number,
  colIdx: number
): CustomTableCellSchema[][] {
  const cell = rows[rowIdx]?.[colIdx];
  if (!cell || cell.hidden) return rows;

  const rSpan = Math.max(1, cell.rowSpan || 1);
  const cSpan = Math.max(1, cell.colSpan || 1);
  const targetRowIdx = rowIdx + rSpan;
  if (targetRowIdx >= rows.length) return rows;

  const neighborLeft = rows[targetRowIdx]?.[colIdx];
  if (!neighborLeft || neighborLeft.hidden) return rows;
  const neighborRSpan = Math.max(1, neighborLeft.rowSpan || 1);
  const neighborCSpan = Math.max(1, neighborLeft.colSpan || 1);
  if (neighborCSpan !== cSpan) return rows;

  for (let r = targetRowIdx; r < targetRowIdx + neighborRSpan; r++) {
    for (let c = colIdx; c < colIdx + cSpan; c++) {
      const checkCell = rows[r]?.[c];
      if (!checkCell) return rows;
      if (r === targetRowIdx && c === colIdx) continue;
      if (!checkCell.hidden && (checkCell.colSpan || 1) > 1) return rows;
    }
  }

  const next = rows.map((r) => r.map((c) => ({ ...c })));
  const combinedContent = [cell.content.trim(), neighborLeft.content.trim()]
    .filter(Boolean)
    .join(' ');

  next[rowIdx][colIdx] = {
    ...next[rowIdx][colIdx],
    content: combinedContent,
    rowSpan: rSpan + neighborRSpan,
  };

  for (let r = targetRowIdx; r < targetRowIdx + neighborRSpan; r++) {
    for (let c = colIdx; c < colIdx + cSpan; c++) {
      next[r][c] = {
        ...next[r][c],
        hidden: true,
        rowSpan: 1,
        colSpan: 1,
      };
    }
  }
  return next;
}

export function splitMergedCell(
  rows: CustomTableCellSchema[][],
  rowIdx: number,
  colIdx: number
): CustomTableCellSchema[][] {
  const cell = rows[rowIdx]?.[colIdx];
  if (!cell) return rows;
  const rSpan = Math.max(1, cell.rowSpan || 1);
  const cSpan = Math.max(1, cell.colSpan || 1);
  if (rSpan === 1 && cSpan === 1) return rows;

  const next = rows.map((r) => r.map((c) => ({ ...c })));
  for (let r = rowIdx; r < Math.min(next.length, rowIdx + rSpan); r++) {
    for (let c = colIdx; c < Math.min(next[r].length, colIdx + cSpan); c++) {
      next[r][c] = {
        ...next[r][c],
        rowSpan: 1,
        colSpan: 1,
        hidden: false,
      };
    }
  }
  return next;
}

export function createDefaultBioMatrixRows(): BioTableRowSchema[] {
  return [
    {
      id: createUid('bio-row'),
      cells: [
        { id: createUid('bc'), label: 'Name of Student', valueTemplate: '{{studentName}}', colSpan: 2, bold: true },
      ],
    },
    {
      id: createUid('bio-row'),
      cells: [
        { id: createUid('bc'), label: "Father's Name", valueTemplate: '{{fatherName}}', colSpan: 1 },
        { id: createUid('bc'), label: "Mother's Name", valueTemplate: '{{motherName}}', colSpan: 1 },
      ],
    },
    {
      id: createUid('bio-row'),
      cells: [
        { id: createUid('bc'), label: 'Class', valueTemplate: '{{className}}', colSpan: 1 },
        { id: createUid('bc'), label: 'Roll No.', valueTemplate: '{{rollNumber}}', colSpan: 1, bold: true },
      ],
    },
    {
      id: createUid('bio-row'),
      cells: [
        { id: createUid('bc'), label: 'Section', valueTemplate: '{{sectionName}}', colSpan: 1 },
        { id: createUid('bc'), label: 'Group', valueTemplate: '{{group}}', colSpan: 1 },
      ],
    },
    {
      id: createUid('bio-row'),
      cells: [
        { id: createUid('bc'), label: 'Student ID', valueTemplate: '{{systemId}}', colSpan: 1 },
        { id: createUid('bc'), label: 'Registration No.', valueTemplate: '{{registrationNumber}}', colSpan: 1 },
      ],
    },
    {
      id: createUid('bio-row'),
      cells: [
        { id: createUid('bc'), label: 'Date of Birth', valueTemplate: '{{dateOfBirth}}', colSpan: 1 },
        { id: createUid('bc'), label: 'Session / Year', valueTemplate: '{{academicYear}}', colSpan: 1 },
      ],
    },
  ];
}

export function createDefaultMarksGroupHeaders(): MarksTableGroupHeaderSchema[] {
  return [
    {
      id: createUid('grp'),
      label: 'Marks Obtained',
      columnKeys: ['ct', 'cq', 'mcq', 'prac', 'components'],
      bgColor: '#e2e8f0',
    },
  ];
}
