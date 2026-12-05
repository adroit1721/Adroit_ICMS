'use client';

import React from 'react';
import { CustomTableBlockSchema } from '@/lib/types';
import { MailMergeContextMap, resolveMailMergeText } from '@/lib/mail-merge';

interface CustomTableBlockRendererProps {
  blocks: CustomTableBlockSchema[];
  placement: CustomTableBlockSchema['placement'];
  mergeContext: MailMergeContextMap;
  accentColor?: string;
}

export default function CustomTableBlockRenderer({
  blocks,
  placement,
  mergeContext,
  accentColor = '#1e3a5f',
}: CustomTableBlockRendererProps) {
  const matching = blocks.filter((b) => b.placement === placement && b.rows.length > 0);
  if (matching.length === 0) return null;

  return (
    <div className="space-y-2">
      {matching.map((tbl) => {
        const cellPy = tbl.compact ? 'py-1 px-2' : 'py-1.5 px-2.5';
        const borderCls =
          tbl.bordered === false ? 'border-0' : 'border border-slate-400';

        return (
          <div key={tbl.id} className="w-full overflow-x-auto print:overflow-visible">
            {tbl.title && (
              <div
                className="text-[10.5px] font-bold uppercase tracking-wider mb-1"
                style={{ color: accentColor }}
              >
                {resolveMailMergeText(tbl.title, mergeContext)}
              </div>
            )}
            <table className={`w-full border-collapse text-[11px] bg-transparent ${borderCls}`}>
              <tbody>
                {tbl.rows.map((row, rIdx) => (
                  <tr key={`row-${tbl.id}-${rIdx}`}>
                    {row.map((cell, cIdx) => {
                      if (cell.hidden) return null;
                      const alignCls =
                        cell.align === 'center'
                          ? 'text-center'
                          : cell.align === 'right'
                          ? 'text-right'
                          : 'text-left';
                      const Tag = cell.isHeader ? 'th' : 'td';
                      const renderedText = resolveMailMergeText(cell.content || '', mergeContext);
                      return (
                        <Tag
                          key={cell.id || `c-${rIdx}-${cIdx}`}
                          rowSpan={Math.max(1, cell.rowSpan || 1)}
                          colSpan={Math.max(1, cell.colSpan || 1)}
                          className={`${cellPy} ${alignCls} ${borderCls} align-middle ${
                            cell.isHeader || cell.bold ? 'font-bold text-slate-900' : 'text-slate-800'
                          }`}
                          style={
                            cell.isHeader
                              ? { backgroundColor: tbl.headerBgColor || '#e2e8f0' }
                              : undefined
                          }
                        >
                          {renderedText || '\u00A0'}
                        </Tag>
                      );
                    })}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        );
      })}
    </div>
  );
}
