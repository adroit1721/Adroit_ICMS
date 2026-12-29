'use client';

import { useState, useMemo } from 'react';
import { CheckCircle2, Settings2, Sparkles, UserCheck } from 'lucide-react';
import { useERPStore } from '@/lib/store';
import {
  AttendanceMode,
  DayAttendanceOwnerMode,
  PeriodRollupRule,
  SectionClassTeacherMapping,
  ShiftType,
} from '@/lib/types';
import {
  deduplicateClassesByName,
  getClassSelectableGroups,
  getEffectiveSectionsForClassGroup,
} from '@/lib/academic-helpers';
import { isTeachingStaff } from '@/lib/teacher-helpers';

export default function AttendancePolicyPanel() {
  const { state, updateInstituteRules, updateAcademicClass } = useERPStore();
  const { instituteRules, academicClasses, teachers, classRoutines } = state;

  const classes = useMemo(
    () => deduplicateClassesByName(academicClasses || []),
    [academicClasses]
  );
  const teachingStaff = useMemo(
    () => (teachers || []).filter((t) => isTeachingStaff(t)),
    [teachers]
  );

  const [defaultMode, setDefaultMode] = useState<AttendanceMode>(
    instituteRules?.defaultAttendanceMode === 'period' ? 'period' : 'day'
  );
  const [defaultOwner, setDefaultOwner] = useState<DayAttendanceOwnerMode>(
    instituteRules?.dayAttendanceOwnerMode === 'class_teacher' ? 'class_teacher' : 'first_period'
  );
  const [defaultLock, setDefaultLock] = useState<boolean>(
    Boolean(instituteRules?.lockAttendanceAfterSubmit)
  );
  const [rollupRule, setRollupRule] = useState<PeriodRollupRule>(
    instituteRules?.periodToDayRollupRule || 'majority'
  );
  const [minPercent, setMinPercent] = useState<number>(
    Number(instituteRules?.minAttendancePercent) || 75
  );
  const [savedMsg, setSavedMsg] = useState<string | null>(null);
  const [selectedClassId, setSelectedClassId] = useState<string>(classes[0]?.id || '');

  const showNotice = (text: string) => {
    setSavedMsg(text);
    setTimeout(() => setSavedMsg(null), 3000);
  };

  const handleSaveGlobal = () => {
    updateInstituteRules({
      defaultAttendanceMode: defaultMode,
      dayAttendanceOwnerMode: defaultOwner,
      lockAttendanceAfterSubmit: defaultLock,
      periodToDayRollupRule: rollupRule,
      minAttendancePercent: Math.min(100, Math.max(10, Number(minPercent) || 75)),
    });
    showNotice('Global attendance policy saved.');
  };

  const activeClass = useMemo(
    () => classes.find((c) => c.id === selectedClassId) || classes[0] || null,
    [classes, selectedClassId]
  );

  const slotRows = useMemo(() => {
    if (!activeClass) return [];
    const shifts =
      activeClass.shifts && activeClass.shifts.length > 0
        ? activeClass.shifts
        : (['Morning'] as ShiftType[]);
    const groups = getClassSelectableGroups(activeClass);
    const effGroups = groups.length > 0 ? groups : ['General'];
    const rows: Array<{ shift: ShiftType; group: string; sectionName: string }> = [];
    for (const sh of shifts) {
      for (const grp of effGroups) {
        const secs = getEffectiveSectionsForClassGroup(
          activeClass,
          grp as 'Science' | 'Humanities' | 'Business Studies' | 'General'
        );
        const effSecs = secs.length > 0 ? secs : ['Common'];
        for (const sec of effSecs) {
          rows.push({ shift: sh, group: grp, sectionName: sec });
        }
      }
    }
    return rows;
  }, [activeClass]);

  const getMappedTeacherId = (shift: ShiftType, group: string, sectionName: string): string => {
    const mappings = activeClass?.classTeacherMappings || [];
    const found = mappings.find(
      (m) =>
        m.shift === shift &&
        String(m.group).toLowerCase() === group.toLowerCase() &&
        String(m.sectionName).toLowerCase() === sectionName.toLowerCase()
    );
    return found?.teacherId || '';
  };

  const handleAssignTeacher = (
    shift: ShiftType,
    group: string,
    sectionName: string,
    teacherId: string
  ) => {
    if (!activeClass) return;
    const prev = activeClass.classTeacherMappings || [];
    const rest = prev.filter(
      (m) =>
        !(
          m.shift === shift &&
          String(m.group).toLowerCase() === group.toLowerCase() &&
          String(m.sectionName).toLowerCase() === sectionName.toLowerCase()
        )
    );
    let next: SectionClassTeacherMapping[] = rest;
    if (teacherId) {
      const t = teachingStaff.find((x) => x.id === teacherId);
      next = [
        ...rest,
        { shift, group, sectionName, teacherId, ...(t?.name ? { teacherName: t.name } : {}) },
      ];
    }
    updateAcademicClass(activeClass.id, { classTeacherMappings: next });
    showNotice(`Updated Class Teacher for ${activeClass.name} (${sectionName}).`);
  };

  const handleCopyFromFirstPeriod = () => {
    if (!activeClass) return;
    const nextMappings: SectionClassTeacherMapping[] = [];
    let matched = 0;

    for (const row of slotRows) {
      const r = (classRoutines || []).find(
        (rt) =>
          rt.className.toLowerCase() === activeClass.name.toLowerCase() &&
          rt.shift === row.shift &&
          (!rt.sectionName ||
            rt.sectionName === 'Common' ||
            rt.sectionName === 'All' ||
            rt.sectionName.toLowerCase() === row.sectionName.toLowerCase())
      );
      const firstPeriod = (r?.periods || []).find((p) => !p.isBreak && p.teacherName);
      if (firstPeriod?.teacherName) {
        const hit = teachingStaff.find(
          (t) => t.name.trim().toLowerCase() === firstPeriod.teacherName.trim().toLowerCase()
        );
        if (hit) {
          nextMappings.push({
            shift: row.shift,
            group: row.group,
            sectionName: row.sectionName,
            teacherId: hit.id,
            teacherName: hit.name,
          });
          matched += 1;
        }
      }
    }

    if (matched === 0) {
      showNotice('No matching 1st-period teacher found in the class routine yet.');
      return;
    }
    updateAcademicClass(activeClass.id, { classTeacherMappings: nextMappings });
    showNotice(`Copied ${matched} Class Teacher mapping(s) from the 1st period routine.`);
  };

  return (
    <div className="space-y-6">
      {savedMsg && (
        <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold flex items-center gap-2">
          <CheckCircle2 className="w-4 h-4 shrink-0" />
          <span>{savedMsg}</span>
        </div>
      )}

      {/* Global Policy Card */}
      <div className="rounded-3xl bg-surface-container-lowest border border-outline-variant/25 p-5 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-outline-variant/15 pb-3">
          <div>
            <h2 className="text-sm font-bold text-on-surface flex items-center gap-2">
              <Settings2 className="w-4 h-4 text-primary-container" />
              <span>Institute Attendance Policy</span>
            </h2>
            <p className="text-xs text-on-surface-variant">
              Control ownership lock, 1st-period Class Teacher rules, and Day-wise vs. Period-wise
              tracking for any wing (Kindergarten, Primary, School, English Medium, or College).
            </p>
          </div>
          <button
            type="button"
            onClick={handleSaveGlobal}
            className="px-4 py-2 rounded-xl bg-primary-container text-on-primary text-xs font-bold cursor-pointer"
          >
            Save Policy
          </button>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 text-xs">
          <div>
            <label className="block text-[10px] font-bold uppercase text-on-surface-variant mb-1">
              Default Tracking Mode
            </label>
            <select
              value={defaultMode}
              onChange={(e) => setDefaultMode(e.target.value as AttendanceMode)}
              className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-semibold"
            >
              <option value="day">Day-wise (Once Daily)</option>
              <option value="period">Period-wise (Every Period)</option>
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase text-on-surface-variant mb-1">
              Day-Wise Roll Call Owner
            </label>
            <select
              value={defaultOwner}
              onChange={(e) => setDefaultOwner(e.target.value as DayAttendanceOwnerMode)}
              className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-semibold"
            >
              <option value="first_period">1st-Period Teacher (Routine)</option>
              <option value="class_teacher">Assigned Class Teacher</option>
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase text-on-surface-variant mb-1">
              Period-to-Day Roll-Up
            </label>
            <select
              value={rollupRule}
              onChange={(e) => setRollupRule(e.target.value as PeriodRollupRule)}
              className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-semibold"
            >
              <option value="majority">Majority of Periods Present</option>
              <option value="first_period">1st Period Status Counts</option>
              <option value="any_present">Present if Any Period Attended</option>
            </select>
          </div>

          <div>
            <label className="block text-[10px] font-bold uppercase text-on-surface-variant mb-1">
              Low-Attendance Alert %
            </label>
            <input
              type="number"
              min={10}
              max={100}
              value={minPercent}
              onChange={(e) => setMinPercent(Number(e.target.value))}
              className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-mono font-bold tabular-nums"
            />
          </div>
        </div>

        <label className="inline-flex items-center gap-2 text-xs font-semibold text-on-surface cursor-pointer select-none pt-1">
          <input
            type="checkbox"
            checked={defaultLock}
            onChange={(e) => setDefaultLock(e.target.checked)}
            className="w-4 h-4 rounded accent-primary-container"
          />
          <span>
            Lock sheet immediately after teacher submits (only Admin / Manager can reopen)
          </span>
        </label>
      </div>

      {/* Per-Class Override & Class Teacher Mapping */}
      <div className="rounded-3xl bg-surface-container-lowest border border-outline-variant/25 p-5 sm:p-6 space-y-5">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-outline-variant/15 pb-3">
          <div>
            <h2 className="text-sm font-bold text-on-surface flex items-center gap-2">
              <UserCheck className="w-4 h-4 text-secondary" />
              <span>Per-Class Mode &amp; Dedicated Class Teacher</span>
            </h2>
            <p className="text-xs text-on-surface-variant">
              Enable Period-wise attendance on any class (even KG or English Medium) and assign
              fixed Class Teachers per section.
            </p>
          </div>

          {activeClass && (
            <button
              type="button"
              onClick={handleCopyFromFirstPeriod}
              className="px-3 py-1.5 rounded-xl bg-surface-container-low hover:bg-surface-container border border-outline-variant/30 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5 text-primary-container" />
              <span>Copy from 1st Period</span>
            </button>
          )}
        </div>

        {/* Per-class mode selector */}
        <div className="overflow-x-auto border border-outline-variant/20 rounded-2xl">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-surface-container-low/70 border-b border-outline-variant/20 text-[10px] uppercase tracking-wider text-on-surface-variant font-bold">
                <th className="px-4 py-2.5">Class</th>
                <th className="px-4 py-2.5">Tracking Mode</th>
                <th className="px-4 py-2.5">Day-Wise Owner</th>
                <th className="px-4 py-2.5">Post-Submit Lock</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-outline-variant/15">
              {classes.map((cls) => (
                <tr key={cls.id} className="hover:bg-surface-container-low/30">
                  <td className="px-4 py-2.5 font-bold text-on-surface">{cls.name}</td>
                  <td className="px-4 py-2.5">
                    <select
                      value={cls.attendanceMode || ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        updateAcademicClass(cls.id, {
                          attendanceMode: val === 'period' || val === 'day' ? val : undefined,
                        });
                        showNotice(`${cls.name} tracking mode updated.`);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-white border border-outline-variant/30 text-xs font-semibold"
                    >
                      <option value="">Default ({defaultMode === 'period' ? 'Period-wise' : 'Day-wise'})</option>
                      <option value="day">Day-wise (Once Daily)</option>
                      <option value="period">Period-wise (Every Period)</option>
                    </select>
                  </td>
                  <td className="px-4 py-2.5">
                    <select
                      value={cls.dayAttendanceOwnerMode || ''}
                      onChange={(e) => {
                        const val = e.target.value;
                        updateAcademicClass(cls.id, {
                          dayAttendanceOwnerMode:
                            val === 'class_teacher' || val === 'first_period' ? val : undefined,
                        });
                        showNotice(`${cls.name} roll-call owner rule updated.`);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-white border border-outline-variant/30 text-xs font-semibold"
                    >
                      <option value="">
                        Default ({defaultOwner === 'class_teacher' ? 'Class Teacher' : '1st Period'})
                      </option>
                      <option value="first_period">1st-Period Routine Teacher</option>
                      <option value="class_teacher">Assigned Class Teacher</option>
                    </select>
                  </td>
                  <td className="px-4 py-2.5">
                    <select
                      value={
                        typeof cls.lockAttendanceAfterSubmit === 'boolean'
                          ? cls.lockAttendanceAfterSubmit
                            ? 'yes'
                            : 'no'
                          : ''
                      }
                      onChange={(e) => {
                        const val = e.target.value;
                        updateAcademicClass(cls.id, {
                          lockAttendanceAfterSubmit:
                            val === 'yes' ? true : val === 'no' ? false : undefined,
                        });
                        showNotice(`${cls.name} lock policy updated.`);
                      }}
                      className="px-2.5 py-1 rounded-lg bg-white border border-outline-variant/30 text-xs font-semibold"
                    >
                      <option value="">Default ({defaultLock ? 'Locked' : 'Editable'})</option>
                      <option value="yes">Lock after submit</option>
                      <option value="no">Allow owner edits today</option>
                    </select>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Dedicated Class Teacher per Section */}
        {classes.length > 0 && (
          <div className="space-y-3 pt-2">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-bold text-on-surface">
                Assign Section Class Teachers for:
              </span>
              <select
                value={activeClass?.id || ''}
                onChange={(e) => setSelectedClassId(e.target.value)}
                className="px-3 py-1.5 rounded-xl bg-surface-container-low border border-outline-variant/30 text-xs font-bold"
              >
                {classes.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="divide-y divide-outline-variant/15 border border-outline-variant/20 rounded-2xl overflow-hidden">
              {slotRows.map((row) => {
                const currentTeacherId = getMappedTeacherId(
                  row.shift,
                  row.group,
                  row.sectionName
                );
                return (
                  <div
                    key={`${row.shift}-${row.group}-${row.sectionName}`}
                    className="px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-white text-xs"
                  >
                    <div>
                      <span className="font-bold text-on-surface">
                        {activeClass?.name} · Section {row.sectionName}
                      </span>
                      <span className="text-on-surface-variant ml-2">
                        {row.group} · {row.shift} Shift
                      </span>
                    </div>
                    <select
                      value={currentTeacherId}
                      onChange={(e) =>
                        handleAssignTeacher(row.shift, row.group, row.sectionName, e.target.value)
                      }
                      className="px-3 py-1.5 rounded-lg bg-surface-container-low border border-outline-variant/30 text-xs font-semibold min-w-[210px]"
                    >
                      <option value="">No fixed Class Teacher</option>
                      {teachingStaff.map((t) => (
                        <option key={t.id} value={t.id}>
                          {t.name}
                        </option>
                      ))}
                    </select>
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
