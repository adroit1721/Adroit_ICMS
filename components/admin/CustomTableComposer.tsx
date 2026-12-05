'use client';

import React, { useState } from 'react';
import { CustomTableBlockSchema, CustomTableCellSchema } from '@/lib/types';
import { MAIL_MERGE_TOKENS } from '@/lib/mail-merge';
import {
  createCustomTableGrid,
  createEmptyCell,
  mergeCellDown,
  mergeCellRight,
  resetTableMerges,
  splitMergedCell,
} from '@/lib/custom-table-utils';
import {
  AlignCenter,
  AlignLeft,
  AlignRight,
  ArrowDownToLine,
  ArrowRightToLine,
  Columns3,
  Grid2x2Plus,
  Plus,
  Rows3,
  Split,
  Trash2,
} from 'lucide-react';

interface CustomTableComposerProps {
  tables: CustomTableBlockSchema[];
  placementOptions: Array<{ value: CustomTableBlockSchema['placement']; label: string }>;
  defaultPlacement: CustomTableBlockSchema['placement'];
  onChange: (nextTables: CustomTableBlockSchema[]) => void;
}

export default function CustomTableComposer({
  tables,
  placementOptions,
  defaultPlacement,
  onChange,
}: CustomTableComposerProps) {
  const [newRows, setNewRows] = useState(3);
  const [newCols, setNewCols] = useState(3);
  const [newTitle, setNewTitle] = useState('');
  const [newPlacement, setNewPlacement] = useState<CustomTableBlockSchema['placement']>(defaultPlacement);
  const [tokenGroup, setTokenGroup] = useState<'All' | 'Student' | 'Exam & Tabulation' | 'Institution'>('All');
  const [tokenSyntax, setTokenSyntax] = useState<'mustache' | 'hash'>('mustache');
  const [selectedCell, setSelectedCell] = useState<{
    tableId: string;
    rowIdx: number;
    colIdx: number;
  } | null>(null);

  const handleAddTable = () => {
    const tbl = createCustomTableGrid(newRows, newCols, newPlacement, newTitle.trim());
    onChange([...tables, tbl]);
    setSelectedCell({ tableId: tbl.id, rowIdx: 0, colIdx: 0 });
    setNewTitle('');
  };

  const updateTable = (tableId: string, updater: (t: CustomTableBlockSchema) => CustomTableBlockSchema) => {
    onChange(tables.map((t) => (t.id === tableId ? updater(t) : t)));
  };

  const handleDeleteTable = (tableId: string) => {
    onChange(tables.filter((t) => t.id !== tableId));
    if (selectedCell?.tableId === tableId) setSelectedCell(null);
  };

  const activeTable = selectedCell ? tables.find((t) => t.id === selectedCell.tableId) : tables[0];
  const activeCellObj =
    activeTable &&
    selectedCell &&
    selectedCell.tableId === activeTable.id
      ? activeTable.rows[selectedCell.rowIdx]?.[selectedCell.colIdx]
      : null;

  const updateSelectedCell = (patch: Partial<CustomTableCellSchema>) => {
    if (!activeTable || !selectedCell || selectedCell.tableId !== activeTable.id) return;
    updateTable(activeTable.id, (tbl) => ({
      ...tbl,
      rows: tbl.rows.map((r, rIdx) =>
        rIdx === selectedCell.rowIdx
          ? r.map((c, cIdx) => (cIdx === selectedCell.colIdx ? { ...c, ...patch } : c))
          : r
      ),
    }));
  };

  return (
    <div className="space-y-4 text-xs">
      {/* Create New N x M Table */}
      <div className="p-3.5 rounded-xl bg-surface-container-low border border-outline-variant/25 space-y-3">
        <div className="flex items-center gap-1.5 font-bold text-on-surface">
          <Grid2x2Plus className="w-4 h-4 text-primary-container" />
          <span>Insert Custom N &times; M Table Block</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-4 gap-2">
          <input
            type="text"
            value={newTitle}
            onChange={(e) => setNewTitle(e.target.value)}
            placeholder="Optional Table Heading"
            className="sm:col-span-2 px-2.5 py-1.5 rounded-lg bg-white border border-outline-variant/30"
          />
          <select
            value={newPlacement}
            onChange={(e) => setNewPlacement(e.target.value as CustomTableBlockSchema['placement'])}
            className="px-2.5 py-1.5 rounded-lg bg-white border border-outline-variant/30 font-semibold"
          >
            {placementOptions.map((opt) => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
          <div className="flex items-center gap-1.5">
            <input
              type="number"
              min={1}
              max={20}
              value={newRows}
              onChange={(e) => setNewRows(Math.max(1, Math.min(20, Number(e.target.value) || 1)))}
              title="Rows (N)"
              className="w-14 px-2 py-1.5 rounded-lg bg-white border border-outline-variant/30 font-mono text-center"
            />
            <span className="font-bold text-on-surface-variant">&times;</span>
            <input
              type="number"
              min={1}
              max={12}
              value={newCols}
              onChange={(e) => setNewCols(Math.max(1, Math.min(12, Number(e.target.value) || 1)))}
              title="Columns (M)"
              className="w-14 px-2 py-1.5 rounded-lg bg-white border border-outline-variant/30 font-mono text-center"
            />
          </div>
        </div>

        <button
          type="button"
          onClick={handleAddTable}
          className="w-full py-2 rounded-lg bg-primary-container hover:bg-primary text-on-primary font-bold inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
        >
          <Plus className="w-4 h-4" />
          <span>Add {newRows} &times; {newCols} Table</span>
        </button>
      </div>

      {/* Existing Custom Tables */}
      {tables.length === 0 ? (
        <div className="p-4 rounded-xl border border-dashed border-outline-variant/40 text-center text-on-surface-variant text-[11px]">
          No custom tables added yet. Create an N &times; M table above to insert dynamic schedules, grading notes, or fee clearance grids.
        </div>
      ) : (
        <div className="space-y-4">
          {tables.map((tbl, tIdx) => {
            const colCount = tbl.rows[0]?.length || 1;
            const isSelectedTable = selectedCell?.tableId === tbl.id;

            return (
              <div
                key={tbl.id}
                className="p-3.5 rounded-xl bg-white border border-outline-variant/35 space-y-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2 border-b border-outline-variant/20">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-bold text-primary-container">
                      Table #{tIdx + 1} ({tbl.rows.length} &times; {colCount})
                    </span>
                    <input
                      type="text"
                      value={tbl.title || ''}
                      onChange={(e) =>
                        updateTable(tbl.id, (prev) => ({
                          ...prev,
                          title: e.target.value || undefined,
                        }))
                      }
                      placeholder="Optional Title"
                      className="px-2 py-1 rounded bg-surface-container-low border border-outline-variant/30 text-[11px] w-40"
                    />
                    <select
                      value={tbl.placement}
                      onChange={(e) =>
                        updateTable(tbl.id, (prev) => ({
                          ...prev,
                          placement: e.target.value as CustomTableBlockSchema['placement'],
                        }))
                      }
                      className="px-2 py-1 rounded bg-surface-container-low border border-outline-variant/30 text-[11px] font-semibold"
                    >
                      {placementOptions.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <label className="inline-flex items-center gap-1 text-[10px] font-semibold cursor-pointer px-1.5 py-1 rounded bg-surface-container-low">
                      <input
                        type="checkbox"
                        checked={tbl.bordered !== false}
                        onChange={(e) =>
                          updateTable(tbl.id, (prev) => ({ ...prev, bordered: e.target.checked }))
                        }
                      />
                      <span>Borders</span>
                    </label>
                    <label className="inline-flex items-center gap-1 text-[10px] font-semibold cursor-pointer px-1.5 py-1 rounded bg-surface-container-low">
                      <input
                        type="checkbox"
                        checked={Boolean(tbl.compact)}
                        onChange={(e) =>
                          updateTable(tbl.id, (prev) => ({ ...prev, compact: e.target.checked }))
                        }
                      />
                      <span>Compact</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => handleDeleteTable(tbl.id)}
                      className="p-1.5 rounded-lg text-error hover:bg-error-container/20 cursor-pointer"
                      title="Delete Table"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>

                {/* Row / Column Structure Controls */}
                <div className="flex flex-wrap items-center gap-1.5 text-[10px]">
                  <button
                    type="button"
                    onClick={() =>
                      updateTable(tbl.id, (prev) => ({
                        ...prev,
                        rows: [
                          ...prev.rows,
                          Array.from({ length: prev.rows[0]?.length || 1 }, () => createEmptyCell('')),
                        ],
                      }))
                    }
                    className="px-2 py-1 rounded-lg bg-surface-container-low hover:bg-surface-container border border-outline-variant/30 font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                  >
                    <Rows3 className="w-3 h-3" />
                    <span>+ Row</span>
                  </button>
                  <button
                    type="button"
                    disabled={tbl.rows.length <= 1}
                    onClick={() => {
                      updateTable(tbl.id, (prev) => ({
                        ...prev,
                        rows: resetTableMerges(prev.rows).slice(0, -1),
                      }));
                      setSelectedCell(null);
                    }}
                    className="px-2 py-1 rounded-lg bg-surface-container-low hover:bg-surface-container disabled:opacity-40 border border-outline-variant/30 font-semibold cursor-pointer whitespace-nowrap"
                  >
                    &minus; Row
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateTable(tbl.id, (prev) => ({
                        ...prev,
                        rows: prev.rows.map((r, rIdx) => [
                          ...r,
                          createEmptyCell(rIdx === 0 ? `Col ${r.length + 1}` : '', rIdx === 0),
                        ]),
                      }))
                    }
                    className="px-2 py-1 rounded-lg bg-surface-container-low hover:bg-surface-container border border-outline-variant/30 font-semibold inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                  >
                    <Columns3 className="w-3 h-3" />
                    <span>+ Col</span>
                  </button>
                  <button
                    type="button"
                    disabled={colCount <= 1}
                    onClick={() => {
                      updateTable(tbl.id, (prev) => ({
                        ...prev,
                        rows: resetTableMerges(prev.rows).map((r) => r.slice(0, -1)),
                      }));
                      setSelectedCell(null);
                    }}
                    className="px-2 py-1 rounded-lg bg-surface-container-low hover:bg-surface-container disabled:opacity-40 border border-outline-variant/30 font-semibold cursor-pointer whitespace-nowrap"
                  >
                    &minus; Col
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      updateTable(tbl.id, (prev) => ({
                        ...prev,
                        rows: resetTableMerges(prev.rows),
                      }))
                    }
                    className="px-2 py-1 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold cursor-pointer ml-auto whitespace-nowrap"
                  >
                    Reset Merges
                  </button>
                </div>

                {/* Interactive Editable Table Matrix */}
                <div className="overflow-x-auto border border-slate-300 rounded-lg">
                  <table className="w-full border-collapse text-[11px]">
                    <tbody>
                      {tbl.rows.map((row, rIdx) => (
                        <tr key={`ed-row-${tbl.id}-${rIdx}`}>
                          {row.map((cell, cIdx) => {
                            if (cell.hidden) return null;
                            const isSelected =
                              isSelectedTable &&
                              selectedCell?.rowIdx === rIdx &&
                              selectedCell?.colIdx === cIdx;
                            return (
                              <td
                                key={cell.id || `ed-cell-${rIdx}-${cIdx}`}
                                rowSpan={Math.max(1, cell.rowSpan || 1)}
                                colSpan={Math.max(1, cell.colSpan || 1)}
                                onClick={() => setSelectedCell({ tableId: tbl.id, rowIdx: rIdx, colIdx: cIdx })}
                                className={`border border-slate-300 p-1.5 cursor-pointer transition-colors min-w-[75px] align-middle ${
                                  isSelected
                                    ? 'ring-2 ring-inset ring-primary-container bg-amber-50/80'
                                    : cell.isHeader
                                    ? 'bg-slate-100 font-bold'
                                    : 'bg-white hover:bg-slate-50'
                                } ${
                                  cell.align === 'center'
                                    ? 'text-center'
                                    : cell.align === 'right'
                                    ? 'text-right'
                                    : 'text-left'
                                }`}
                              >
                                <div className={cell.bold || cell.isHeader ? 'font-bold' : ''}>
                                  {cell.content || (
                                    <span className="text-slate-400 italic text-[10px]">Empty</span>
                                  )}
                                </div>
                                {((cell.rowSpan || 1) > 1 || (cell.colSpan || 1) > 1) && (
                                  <span className="text-[9px] font-mono text-primary-container block">
                                    Span {cell.rowSpan || 1}&times;{cell.colSpan || 1}
                                  </span>
                                )}
                              </td>
                            );
                          })}
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>

                {/* Selected Cell Inspector */}
                {isSelectedTable && activeCellObj && (
                  <div className="p-3 rounded-xl bg-amber-50/70 border border-amber-300/70 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-bold text-amber-950 text-[11px]">
                        Selected Cell (Row {selectedCell!.rowIdx + 1}, Col {selectedCell!.colIdx + 1})
                      </span>
                      <div className="flex flex-wrap items-center gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            updateTable(tbl.id, (prev) => ({
                              ...prev,
                              rows: mergeCellRight(prev.rows, selectedCell!.rowIdx, selectedCell!.colIdx),
                            }))
                          }
                          className="px-2 py-1 rounded bg-white border border-slate-300 hover:border-primary-container font-semibold inline-flex items-center gap-1 cursor-pointer text-[10px] whitespace-nowrap"
                        >
                          <ArrowRightToLine className="w-3 h-3" />
                          <span>Merge Right</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            updateTable(tbl.id, (prev) => ({
                              ...prev,
                              rows: mergeCellDown(prev.rows, selectedCell!.rowIdx, selectedCell!.colIdx),
                            }))
                          }
                          className="px-2 py-1 rounded bg-white border border-slate-300 hover:border-primary-container font-semibold inline-flex items-center gap-1 cursor-pointer text-[10px] whitespace-nowrap"
                        >
                          <ArrowDownToLine className="w-3 h-3" />
                          <span>Merge Down</span>
                        </button>
                        {((activeCellObj.rowSpan || 1) > 1 || (activeCellObj.colSpan || 1) > 1) && (
                          <button
                            type="button"
                            onClick={() =>
                              updateTable(tbl.id, (prev) => ({
                                ...prev,
                                rows: splitMergedCell(prev.rows, selectedCell!.rowIdx, selectedCell!.colIdx),
                              }))
                            }
                            className="px-2 py-1 rounded bg-white border border-amber-400 text-amber-950 font-semibold inline-flex items-center gap-1 cursor-pointer text-[10px] whitespace-nowrap"
                          >
                            <Split className="w-3 h-3" />
                            <span>Split Cell</span>
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <input
                        type="text"
                        value={activeCellObj.content}
                        onChange={(e) => updateSelectedCell({ content: e.target.value })}
                        placeholder="Cell text or {{token}}..."
                        className="flex-1 min-w-[160px] px-2.5 py-1.5 rounded-lg bg-white border border-slate-300"
                      />
                      <label className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-white border border-slate-300 cursor-pointer font-semibold">
                        <input
                          type="checkbox"
                          checked={Boolean(activeCellObj.isHeader)}
                          onChange={(e) =>
                            updateSelectedCell({ isHeader: e.target.checked, bold: e.target.checked })
                          }
                        />
                        <span>Header</span>
                      </label>
                      <label className="inline-flex items-center gap-1 px-2 py-1.5 rounded-lg bg-white border border-slate-300 cursor-pointer font-semibold">
                        <input
                          type="checkbox"
                          checked={Boolean(activeCellObj.bold)}
                          onChange={(e) => updateSelectedCell({ bold: e.target.checked })}
                        />
                        <span>Bold</span>
                      </label>
                      <div className="flex items-center rounded-lg bg-white border border-slate-300 overflow-hidden">
                        {(
                          [
                            { val: 'left', Icon: AlignLeft },
                            { val: 'center', Icon: AlignCenter },
                            { val: 'right', Icon: AlignRight },
                          ] as const
                        ).map(({ val, Icon }) => (
                          <button
                            key={val}
                            type="button"
                            onClick={() => updateSelectedCell({ align: val })}
                            className={`p-1.5 cursor-pointer ${
                              (activeCellObj.align || 'left') === val
                                ? 'bg-primary-container text-on-primary'
                                : 'text-slate-700 hover:bg-slate-100'
                            }`}
                          >
                            <Icon className="w-3 h-3" />
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1.5 pt-1 border-t border-amber-200/80">
                      <div className="flex flex-wrap items-center justify-between gap-1.5 text-[10px]">
                        <div className="flex flex-wrap items-center gap-1">
                          {(['All', 'Student', 'Exam & Tabulation', 'Institution'] as const).map((grp) => (
                            <button
                              key={grp}
                              type="button"
                              onClick={() => setTokenGroup(grp)}
                              className={`px-2 py-0.5 rounded font-semibold cursor-pointer whitespace-nowrap shrink-0 ${
                                tokenGroup === grp
                                  ? 'bg-primary-container text-on-primary'
                                  : 'bg-white border border-slate-300 text-slate-700 hover:border-primary-container'
                              }`}
                            >
                              {grp}
                            </button>
                          ))}
                        </div>
                        <div className="flex items-center rounded border border-slate-300 overflow-hidden font-mono shrink-0">
                          <button
                            type="button"
                            onClick={() => setTokenSyntax('mustache')}
                            className={`px-1.5 py-0.5 cursor-pointer whitespace-nowrap ${
                              tokenSyntax === 'mustache'
                                ? 'bg-primary-container text-on-primary font-bold'
                                : 'bg-white text-slate-700'
                            }`}
                          >
                            {'{{token}}'}
                          </button>
                          <button
                            type="button"
                            onClick={() => setTokenSyntax('hash')}
                            className={`px-1.5 py-0.5 cursor-pointer whitespace-nowrap ${
                              tokenSyntax === 'hash'
                                ? 'bg-primary-container text-on-primary font-bold'
                                : 'bg-white text-slate-700'
                            }`}
                          >
                            #token
                          </button>
                        </div>
                      </div>
                      <div className="flex flex-wrap gap-1 max-h-28 overflow-y-auto pr-0.5">
                        {MAIL_MERGE_TOKENS.filter(
                          (tok) => tokenGroup === 'All' || tok.group === tokenGroup
                        ).map((tok) => {
                          const tokenText = tokenSyntax === 'mustache' ? tok.token : tok.hashAlias;
                          return (
                            <button
                              key={tok.token}
                              type="button"
                              onClick={() =>
                                updateSelectedCell({
                                  content: activeCellObj.content
                                    ? `${activeCellObj.content} ${tokenText}`
                                    : tokenText,
                                })
                              }
                              className="px-1.5 py-0.5 rounded bg-white border border-slate-300 hover:border-primary-container text-[10px] font-mono text-primary-container cursor-pointer whitespace-nowrap shrink-0"
                              title={`${tok.label} (e.g. ${tok.sample})`}
                            >
                              +{tokenText}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
