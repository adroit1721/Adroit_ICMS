'use client';

import { useMemo, useState } from 'react';
import {
  AcademicClass,
  AcademicGroup,
  Exam,
  InstituteRules,
  MarkEntry,
  Student,
  Subject,
} from '@/lib/types';
import { getEffectiveSectionsForClassGroup } from '@/lib/academic-helpers';
import { compileStudentExamRecord } from '@/lib/grading-engine';
import {
  AlertCircle,
  CheckCircle2,
  Layers,
  ListOrdered,
  Save,
  Sparkles,
  X,
} from 'lucide-react';

interface GroupAllocationModalProps {
  students: Student[];
  academicClasses: AcademicClass[];
  exams: Exam[];
  subjects: Subject[];
  markEntries: MarkEntry[];
  instituteRules: InstituteRules;
  defaultClassName?: string;
  onSave: (
    assignments: Array<{
      studentId: string;
      group: AcademicGroup;
      sectionName?: string;
      rollNumber?: number;
    }>
  ) => Promise<{ ok: boolean; updatedCount?: number; error?: string }>;
  onSaved: (count: number) => void;
  onClose: () => void;
}

export default function GroupAllocationModal({
  students,
  academicClasses,
  exams,
  subjects,
  markEntries,
  instituteRules,
  defaultClassName,
  onSave,
  onSaved,
  onClose,
}: GroupAllocationModalProps) {
  const groupedOrSeniorClasses = useMemo(() => {
    const grouped = academicClasses.filter(
      (c) =>
        c.hasGroups ||
        (c.groups || []).some((g) => g !== 'General') ||
        /9|10|11|12|eight|8/i.test(c.name)
    );
    const list = grouped.length > 0 ? grouped : academicClasses;
    const seen = new Set<string>();
    return list.filter((c) => {
      if (seen.has(c.name)) return false;
      seen.add(c.name);
      return true;
    });
  }, [academicClasses]);

  const initialClass =
    (defaultClassName && groupedOrSeniorClasses.some((c) => c.name === defaultClassName)
      ? defaultClassName
      : groupedOrSeniorClasses.find((c) => /9/i.test(c.name))?.name) ||
    groupedOrSeniorClasses[0]?.name ||
    'Class 9';

  const [selectedClass, setSelectedClass] = useState(initialClass);
  const [onlyProvisional, setOnlyProvisional] = useState(false);
  const [selectedExamId, setSelectedExamId] = useState(exams[0]?.id || '');
  const [drafts, setDrafts] = useState<
    Record<string, { group: AcademicGroup; sectionName: string; rollNumber: number }>
  >({});
  const [saving, setSaving] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const classObj = useMemo(
    () => academicClasses.find((c) => c.name === selectedClass),
    [academicClasses, selectedClass]
  );

  const validGroupChoices = useMemo<AcademicGroup[]>(() => {
    const base = (classObj?.groups || []).filter((g) => g !== 'General');
    return base.length > 0 ? base : ['Science', 'Business Studies', 'Humanities'];
  }, [classObj]);

  const classStudents = useMemo(() => {
    return students
      .filter((s) => {
        if (s.status !== 'Active') return false;
        if (s.className !== selectedClass) return false;
        if (onlyProvisional && s.group !== 'General') return false;
        return true;
      })
      .sort((a, b) => a.rollNumber - b.rollNumber);
  }, [students, selectedClass, onlyProvisional]);

  const selectedExam = useMemo(
    () => exams.find((e) => e.id === selectedExamId),
    [exams, selectedExamId]
  );

  const studentMetrics = useMemo(() => {
    const map = new Map<string, { gpa?: number; totalMarks?: number; isPassed?: boolean }>();
    if (!selectedExam) return map;
    const combinePaired = instituteRules.combinePairedPapersInResult ?? true;
    const snapshotMap = new Map(
      (selectedExam.savedTabulation?.records || []).map((r) => [r.studentId, r])
    );

    for (const stu of classStudents) {
      const snap = snapshotMap.get(stu.id);
      if (snap) {
        map.set(stu.id, {
          gpa: snap.finalGPA,
          totalMarks: snap.totalMarksObtained,
          isPassed: snap.isPassed,
        });
        continue;
      }
      const hasMarks = markEntries.some(
        (m) => m.examId === selectedExam.id && m.studentId === stu.id
      );
      if (!hasMarks) continue;
      const compiled = compileStudentExamRecord(stu, selectedExam, subjects, markEntries, {
        combinePairedPapers: combinePaired,
      });
      map.set(stu.id, {
        gpa: compiled.finalGPA,
        totalMarks: compiled.totalMarksObtained,
        isPassed: compiled.isPassed,
      });
    }
    return map;
  }, [classStudents, selectedExam, markEntries, subjects, instituteRules]);

  const getRowValues = (stu: Student) => {
    const d = drafts[stu.id];
    const grp = d?.group ?? stu.group ?? 'General';
    const secs = getEffectiveSectionsForClassGroup(classObj, grp);
    const sec = d?.sectionName ?? (secs.includes(stu.sectionName) ? stu.sectionName : secs[0] || 'Common');
    const roll = d?.rollNumber ?? stu.rollNumber;
    return { group: grp, sectionName: sec, rollNumber: roll, secs };
  };

  const handleApplyAllFirstChoices = () => {
    const next: Record<string, { group: AcademicGroup; sectionName: string; rollNumber: number }> = {
      ...drafts,
    };
    let applied = 0;
    for (const stu of classStudents) {
      const choice = stu.groupPreference?.firstChoice;
      if (choice && validGroupChoices.includes(choice)) {
        const secs = getEffectiveSectionsForClassGroup(classObj, choice);
        const current = getRowValues(stu);
        next[stu.id] = {
          group: choice,
          sectionName: secs.includes(current.sectionName) ? current.sectionName : secs[0] || 'Common',
          rollNumber: current.rollNumber,
        };
        applied++;
      }
    }
    if (applied === 0) {
      setErrorMsg('No students in this filtered list have submitted a 1st Choice group preference yet.');
      return;
    }
    setErrorMsg(null);
    setDrafts(next);
  };

  const handleMeritRenumberByGroup = () => {
    // Sort students within each (group, section) by GPA desc, totalMarks desc, then existing roll asc
    const groupedBuckets = new Map<string, Array<{ stu: Student; sec: string; grp: AcademicGroup }>>();
    for (const stu of classStudents) {
      const row = getRowValues(stu);
      const key = `${row.group}::${row.sectionName}`;
      const list = groupedBuckets.get(key) || [];
      list.push({ stu, sec: row.sectionName, grp: row.group });
      groupedBuckets.set(key, list);
    }

    const next: Record<string, { group: AcademicGroup; sectionName: string; rollNumber: number }> = {
      ...drafts,
    };
    for (const items of groupedBuckets.values()) {
      items.sort((a, b) => {
        const ma = studentMetrics.get(a.stu.id);
        const mb = studentMetrics.get(b.stu.id);
        if ((mb?.gpa ?? -1) !== (ma?.gpa ?? -1)) return (mb?.gpa ?? -1) - (ma?.gpa ?? -1);
        if ((mb?.totalMarks ?? -1) !== (ma?.totalMarks ?? -1)) {
          return (mb?.totalMarks ?? -1) - (ma?.totalMarks ?? -1);
        }
        return a.stu.rollNumber - b.stu.rollNumber;
      });
      items.forEach((entry, idx) => {
        next[entry.stu.id] = {
          group: entry.grp,
          sectionName: entry.sec,
          rollNumber: idx + 1,
        };
      });
    }
    setErrorMsg(null);
    setDrafts(next);
  };

  const dirtyAssignments = useMemo(() => {
    const out: Array<{
      studentId: string;
      group: AcademicGroup;
      sectionName: string;
      rollNumber: number;
    }> = [];
    for (const stu of classStudents) {
      const d = drafts[stu.id];
      if (!d) continue;
      if (
        d.group !== stu.group ||
        d.sectionName !== stu.sectionName ||
        d.rollNumber !== stu.rollNumber
      ) {
        out.push({
          studentId: stu.id,
          group: d.group,
          sectionName: d.sectionName,
          rollNumber: d.rollNumber,
        });
      }
    }
    return out;
  }, [classStudents, drafts]);

  const handleSaveAll = async () => {
    if (dirtyAssignments.length === 0) {
      onClose();
      return;
    }
    setErrorMsg(null);
    setSaving(true);
    try {
      const res = await onSave(dirtyAssignments);
      if (!res.ok) {
        setErrorMsg(res.error || 'Failed to save group allocations.');
        return;
      }
      onSaved(res.updatedCount ?? dirtyAssignments.length);
    } finally {
      setSaving(false);
    }
  };

  const withPreferencesCount = classStudents.filter((s) => Boolean(s.groupPreference?.firstChoice)).length;
  const provisionalCount = classStudents.filter((s) => s.group === 'General').length;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/60 backdrop-blur-xs">
      <div className="bg-surface-container-lowest rounded-3xl w-full max-w-6xl max-h-[92vh] flex flex-col shadow-2xl border border-outline-variant/25 overflow-hidden text-xs">
        {/* Header */}
        <div className="px-6 py-4 border-b border-outline-variant/20 bg-surface-container-low/70 flex items-center justify-between gap-3 shrink-0">
          <div>
            <div className="text-[10px] font-bold uppercase tracking-wider text-primary-container flex items-center gap-1.5">
              <Layers className="w-3.5 h-3.5" />
              Admin Group Allocation &amp; Merit Review Desk
            </div>
            <h3 className="text-base font-bold text-on-surface">
              Assign Academic Groups (Science / Business Studies / Humanities) &amp; Merit Rolls
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-xl hover:bg-surface-container cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Filters & Quick Batch Controls */}
        <div className="px-6 py-4 border-b border-outline-variant/20 bg-white space-y-3 shrink-0">
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 items-end">
            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-on-surface-variant mb-1">
                Class Cohort
              </label>
              <select
                value={selectedClass}
                onChange={(e) => {
                  setSelectedClass(e.target.value);
                  setDrafts({});
                }}
                className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-semibold"
              >
                {groupedOrSeniorClasses.map((c) => (
                  <option key={c.id} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-[10px] font-bold uppercase tracking-wider text-on-surface-variant mb-1">
                Reference Exam (For GPA / Merit)
              </label>
              <select
                value={selectedExamId}
                onChange={(e) => setSelectedExamId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-semibold"
              >
                <option value="">No Exam Reference</option>
                {exams.map((ex) => (
                  <option key={ex.id} value={ex.id}>
                    {ex.title} ({ex.academicYear})
                  </option>
                ))}
              </select>
            </div>

            <label className="flex items-center justify-between px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/25 font-semibold cursor-pointer">
              <span>Show Provisional (General) Only</span>
              <input
                type="checkbox"
                checked={onlyProvisional}
                onChange={(e) => setOnlyProvisional(e.target.checked)}
                className="w-4 h-4"
              />
            </label>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-outline-variant/15">
            <div className="text-[11px] text-on-surface-variant">
              <strong className="text-on-surface">{classStudents.length}</strong> active student(s) in{' '}
              {selectedClass} &bull;{' '}
              <strong className="text-amber-800">{provisionalCount}</strong> Provisional (General) &bull;{' '}
              <strong className="text-emerald-800">{withPreferencesCount}</strong> submitted group choice(s) &bull; Permanent Student IDs remain unchanged
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleApplyAllFirstChoices}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-secondary/15 hover:bg-secondary/25 text-secondary border border-secondary/30 font-bold cursor-pointer"
              >
                <Sparkles className="w-3.5 h-3.5" />
                Apply All 1st Choices
              </button>
              <button
                type="button"
                onClick={handleMeritRenumberByGroup}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-surface-container hover:bg-surface-container-high border border-outline-variant/30 font-bold cursor-pointer"
              >
                <ListOrdered className="w-3.5 h-3.5" />
                Auto-Number Merit Rolls by Group
              </button>
            </div>
          </div>

          {errorMsg && (
            <div className="p-2.5 rounded-xl bg-error-container/30 border border-error/30 text-error font-semibold flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{errorMsg}</span>
            </div>
          )}
        </div>

        {/* Table */}
        <div className="flex-1 overflow-y-auto px-6 py-3">
          {classStudents.length === 0 ? (
            <div className="py-12 text-center text-on-surface-variant">
              No active students matched {selectedClass}
              {onlyProvisional ? ' with Provisional (General) group' : ''}.
            </div>
          ) : (
            <table className="w-full text-left border-collapse">
              <thead className="sticky top-0 bg-surface-container-low z-10">
                <tr className="border-b border-outline-variant/25 text-on-surface-variant text-[11px]">
                  <th className="py-2.5 px-3 font-semibold">Student (Permanent ID)</th>
                  <th className="py-2.5 px-3 font-semibold">Exam GPA / Marks</th>
                  <th className="py-2.5 px-3 font-semibold">Student Group Preference</th>
                  <th className="py-2.5 px-3 font-semibold">Assign Group</th>
                  <th className="py-2.5 px-3 font-semibold">Section</th>
                  <th className="py-2.5 px-3 font-semibold w-24">Roll No.</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-outline-variant/15">
                {classStudents.map((stu) => {
                  const row = getRowValues(stu);
                  const metric = studentMetrics.get(stu.id);
                  const pref = stu.groupPreference;
                  const isChanged =
                    row.group !== stu.group ||
                    row.sectionName !== stu.sectionName ||
                    row.rollNumber !== stu.rollNumber;

                  return (
                    <tr
                      key={stu.id}
                      className={isChanged ? 'bg-primary-container/5' : 'hover:bg-surface-container-low/40'}
                    >
                      <td className="py-2.5 px-3">
                        <div className="font-bold text-on-surface">{stu.fullName}</div>
                        <div className="font-mono text-[11px] text-on-surface-variant tabular-nums">
                          {stu.systemId} &bull; Current: {stu.group} (Roll #{stu.rollNumber})
                        </div>
                      </td>

                      <td className="py-2.5 px-3 font-mono tabular-nums">
                        {metric ? (
                          <div>
                            <span className="font-bold text-on-surface">
                              GPA {(metric.gpa ?? 0).toFixed(2)}
                            </span>
                            <span className="text-[11px] text-on-surface-variant ml-1.5">
                              ({metric.totalMarks ?? 0})
                            </span>
                          </div>
                        ) : (
                          <span className="text-on-surface-variant">—</span>
                        )}
                      </td>

                      <td className="py-2.5 px-3">
                        {pref ? (
                          <div className="space-y-0.5">
                            <div>
                              <span className="font-bold text-primary-container">
                                1st: {pref.firstChoice}
                              </span>
                              {pref.secondChoice && (
                                <span className="text-on-surface-variant ml-2">
                                  2nd: {pref.secondChoice}
                                </span>
                              )}
                            </div>
                            {pref.note && (
                              <div className="text-[10px] text-on-surface-variant italic truncate max-w-[220px]">
                                &ldquo;{pref.note}&rdquo;
                              </div>
                            )}
                          </div>
                        ) : (
                          <span className="text-on-surface-variant italic">Not submitted</span>
                        )}
                      </td>

                      <td className="py-2.5 px-3">
                        <select
                          value={row.group}
                          onChange={(e) => {
                            const nextGrp = e.target.value as AcademicGroup;
                            const nextSecs = getEffectiveSectionsForClassGroup(classObj, nextGrp);
                            const nextSec = nextSecs.includes(row.sectionName)
                              ? row.sectionName
                              : nextSecs[0] || 'Common';
                            setDrafts((prev) => ({
                              ...prev,
                              [stu.id]: {
                                group: nextGrp,
                                sectionName: nextSec,
                                rollNumber: row.rollNumber,
                              },
                            }));
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-surface-container-low border border-outline-variant/30 font-semibold"
                        >
                          <option value="General">General (Provisional)</option>
                          {validGroupChoices.map((g) => (
                            <option key={g} value={g}>
                              {g}
                            </option>
                          ))}
                        </select>
                      </td>

                      <td className="py-2.5 px-3">
                        <select
                          value={
                            row.secs.includes(row.sectionName)
                              ? row.sectionName
                              : row.secs[0] || 'Common'
                          }
                          onChange={(e) =>
                            setDrafts((prev) => ({
                              ...prev,
                              [stu.id]: {
                                group: row.group,
                                sectionName: e.target.value,
                                rollNumber: row.rollNumber,
                              },
                            }))
                          }
                          className="px-2.5 py-1.5 rounded-lg bg-surface-container-low border border-outline-variant/30 font-medium"
                        >
                          {row.secs.map((sec) => (
                            <option key={sec} value={sec}>
                              {sec === 'Common' ? 'Combined' : `Sec ${sec}`}
                            </option>
                          ))}
                        </select>
                      </td>

                      <td className="py-2.5 px-3">
                        <input
                          type="number"
                          min={1}
                          value={row.rollNumber}
                          onChange={(e) =>
                            setDrafts((prev) => ({
                              ...prev,
                              [stu.id]: {
                                group: row.group,
                                sectionName: row.sectionName,
                                rollNumber: Math.max(1, parseInt(e.target.value, 10) || 1),
                              },
                            }))
                          }
                          className="w-20 px-2.5 py-1.5 rounded-lg bg-surface-container-low border border-outline-variant/30 font-mono font-bold tabular-nums"
                        />
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          )}
        </div>

        {/* Footer */}
        <div className="px-6 py-4 border-t border-outline-variant/20 bg-surface-container-low/60 flex items-center justify-between gap-3 shrink-0">
          <div className="text-[11px] text-on-surface-variant flex items-center gap-1.5">
            <CheckCircle2 className="w-4 h-4 text-emerald-700" />
            <span>
              Pending edits: <strong className="text-on-surface">{dirtyAssignments.length}</strong> student(s)
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl border border-outline-variant/30 font-semibold cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={saving || dirtyAssignments.length === 0}
              onClick={() => void handleSaveAll()}
              className="inline-flex items-center gap-1.5 px-5 py-2 rounded-xl bg-primary-container hover:bg-primary disabled:opacity-50 text-on-primary font-bold cursor-pointer"
            >
              <Save className="w-4 h-4" />
              {saving ? 'Saving Groups...' : `Save Group Assignments (${dirtyAssignments.length})`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
