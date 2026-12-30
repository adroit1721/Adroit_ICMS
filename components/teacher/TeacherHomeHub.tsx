'use client';

import { useMemo, useState, useEffect } from 'react';
import Link from 'next/link';
import {
  Bell,
  CalendarCheck,
  CheckCircle2,
  ChevronRight,
  ClipboardEdit,
  Clock,
  GraduationCap,
  KeyRound,
  Shield,
  User,
} from 'lucide-react';
import { ClassRoutineDay, Exam, Notice, Teacher } from '@/lib/types';
import { formatDateDDMMYYYY, formatTime12h } from '@/lib/academic-helpers';

export type TeacherHubDestination =
  | 'home'
  | 'marks'
  | 'attendance'
  | 'routine'
  | 'notices'
  | 'profile';

interface TeacherHomeHubProps {
  teacher: Teacher;
  schoolName: string;
  classRoutines: ClassRoutineDay[];
  exams: Exam[];
  notices: Notice[];
  onNavigate: (tab: TeacherHubDestination) => void;
  onOpenPasswordModal: () => void;
}

const WEEKDAY_NAMES = [
  'Sunday',
  'Monday',
  'Tuesday',
  'Wednesday',
  'Thursday',
  'Friday',
  'Saturday',
];

function getTodayInfoBD(): { weekday: string; dateLabel: string; greeting: string } {
  try {
    const now = new Date();
    const weekday = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Dhaka',
      weekday: 'long',
    }).format(now);
    const dateLabel = new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Dhaka',
      day: 'numeric',
      month: 'short',
      year: 'numeric',
    }).format(now);
    const hour = Number(
      new Intl.DateTimeFormat('en-US', {
        timeZone: 'Asia/Dhaka',
        hour: 'numeric',
        hour12: false,
      }).format(now)
    );
    const greeting =
      hour < 12 ? 'Good morning' : hour < 17 ? 'Good afternoon' : 'Good evening';
    return { weekday, dateLabel, greeting };
  } catch {
    const d = new Date();
    return {
      weekday: WEEKDAY_NAMES[d.getDay()] || 'Today',
      dateLabel: d.toDateString(),
      greeting: 'Welcome back',
    };
  }
}

export default function TeacherHomeHub({
  teacher,
  schoolName,
  classRoutines,
  exams,
  notices,
  onNavigate,
  onOpenPasswordModal,
}: TeacherHomeHubProps) {
  const today = useMemo(() => getTodayInfoBD(), []);
  const teacherNameNorm = useMemo(
    () => String(teacher.name || '').trim().toLowerCase(),
    [teacher.name]
  );

  const todaysPeriods = useMemo(() => {
    const items: Array<{
      key: string;
      time: string;
      endTime?: string;
      period: string;
      subjectName: string;
      className: string;
      sectionName: string;
      shift: string;
      room?: string;
    }> = [];

    for (const r of classRoutines || []) {
      if (String(r.day || '').trim().toLowerCase() !== today.weekday.toLowerCase()) {
        continue;
      }
      for (let idx = 0; idx < (r.periods || []).length; idx++) {
        const p = r.periods[idx];
        if (p.isBreak) continue;

        if (
          teacherNameNorm &&
          String(p.teacherName || '').trim().toLowerCase() === teacherNameNorm
        ) {
          items.push({
            key: `${r.id}-${idx}-main`,
            time: p.time,
            endTime: p.endTime,
            period: p.period,
            subjectName: p.subjectName,
            className: r.className,
            sectionName: r.sectionName,
            shift: r.shift,
            room: p.room,
          });
          continue;
        }

        if (p.groupSplits) {
          for (const [grp, gs] of Object.entries(p.groupSplits)) {
            if (
              gs &&
              teacherNameNorm &&
              String(gs.teacherName || '').trim().toLowerCase() === teacherNameNorm
            ) {
              items.push({
                key: `${r.id}-${idx}-${grp}`,
                time: p.time,
                endTime: p.endTime,
                period: p.period,
                subjectName: gs.subjectName,
                className: `${r.className} (${grp})`,
                sectionName: r.sectionName,
                shift: r.shift,
                room: gs.room || p.room,
              });
            }
          }
        }

        if (p.parallelSessions) {
          for (const ps of p.parallelSessions) {
            if (
              teacherNameNorm &&
              String(ps.teacherName || '').trim().toLowerCase() === teacherNameNorm
            ) {
              items.push({
                key: `${r.id}-${idx}-${ps.id}`,
                time: p.time,
                endTime: p.endTime,
                period: p.period,
                subjectName: ps.subjectName,
                className: r.className,
                sectionName: r.sectionName,
                shift: r.shift,
                room: ps.room || p.room,
              });
            }
          }
        }
      }
    }
    return items;
  }, [classRoutines, teacherNameNorm, today.weekday]);

  const assignedClassCount = useMemo(() => {
    const cls = new Set<string>();
    for (const a of teacher.assignedClasses || []) {
      if (a.className) cls.add(a.className.trim().toLowerCase());
    }
    for (const r of classRoutines || []) {
      const hit = (r.periods || []).some((p) => {
        if (
          teacherNameNorm &&
          String(p.teacherName || '').trim().toLowerCase() === teacherNameNorm
        ) {
          return true;
        }
        if (
          p.groupSplits &&
          Object.values(p.groupSplits).some(
            (gs) =>
              teacherNameNorm &&
              String(gs?.teacherName || '').trim().toLowerCase() === teacherNameNorm
          )
        ) {
          return true;
        }
        if (
          p.parallelSessions &&
          p.parallelSessions.some(
            (ps) =>
              teacherNameNorm &&
              String(ps?.teacherName || '').trim().toLowerCase() === teacherNameNorm
          )
        ) {
          return true;
        }
        return false;
      });
      if (hit && r.className) cls.add(r.className.trim().toLowerCase());
    }
    for (const exam of exams || []) {
      for (const ea of exam.examinerAssignments || []) {
        if (ea.teacherId === teacher.id && ea.className) {
          cls.add(ea.className.trim().toLowerCase());
        }
      }
    }
    return cls.size;
  }, [teacher, classRoutines, exams, teacherNameNorm]);

  const markAssignmentsCount = useMemo(() => {
    let total = 0;
    for (const exam of exams || []) {
      if (exam.status === 'Published') continue;
      for (const ea of exam.examinerAssignments || []) {
        if (ea.teacherId === teacher.id) total += 1;
      }
    }
    return total;
  }, [exams, teacher.id]);

  const latestNotices = useMemo(() => (notices || []).slice(0, 3), [notices]);
  const firstName = (teacher.name || 'Teacher').split(' ')[0];

  const [myAttStatus, setMyAttStatus] = useState<{
    submittedSlots: number;
    totalSlots: number;
    pendingCount: number;
    pendingLateFlagsCount: number;
    isHolidayToday: boolean;
    slots: Array<{
      className: string;
      sectionName: string;
      shift: string;
      attendanceMode: 'day' | 'period';
      periodKey: string;
      periodLabel: string;
      isSubmitted: boolean;
      proxyTeacherName: string | null;
    }>;
  } | null>(null);

  useEffect(() => {
    let active = true;
    fetch('/api/attendance/status', { cache: 'no-store', credentials: 'include' })
      .then((res) => (res.ok ? res.json() : null))
      .then((json) => {
        if (!active || !json?.summary) return;
        setMyAttStatus({
          submittedSlots: Number(json.summary.submittedSlots || 0),
          totalSlots: Number(json.summary.totalSlots || 0),
          pendingCount: Number(json.summary.pendingCount || 0),
          pendingLateFlagsCount: Number(json.summary.pendingLateFlagsCount || 0),
          isHolidayToday: Boolean(json.isHolidayToday),
          slots: Array.isArray(json.slots) ? json.slots : [],
        });
      })
      .catch(() => {
        // Non-blocking hub enhancement
      });
    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="space-y-6">
      {/* Greeting Header Card */}
      <section className="rounded-3xl bg-white border border-outline-variant/25 p-5 sm:p-7 flex flex-col sm:flex-row sm:items-center justify-between gap-5">
        <div className="flex items-center gap-4 min-w-0">
          {teacher.avatarUrl ? (
            <img
              src={teacher.avatarUrl}
              alt={teacher.name}
              referrerPolicy="no-referrer"
              className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl object-cover border border-outline-variant/30 shrink-0"
            />
          ) : (
            <div className="w-14 h-14 sm:w-16 sm:h-16 rounded-2xl bg-secondary text-white font-bold text-lg flex items-center justify-center shrink-0">
              {(teacher.name || 'T').slice(0, 2).toUpperCase()}
            </div>
          )}
          <div className="min-w-0">
            <p className="text-xs text-on-surface-variant">
              {today.weekday} · {today.dateLabel}
            </p>
            <h1 className="font-headline-lg text-xl sm:text-2xl font-bold text-on-surface tracking-tight truncate mt-0.5">
              {today.greeting}, {firstName}
            </h1>
            <p className="text-xs text-on-surface-variant truncate mt-0.5">
              {teacher.designation || 'Faculty'}
              {teacher.department ? ` · ${teacher.department}` : ''}
              {teacher.employeeId ? ` · ${teacher.employeeId}` : ''}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {teacher.isHeadOfInstitution && (
            <Link
              href="/head-of-institute"
              className="min-h-[44px] flex-1 sm:flex-none px-4 py-2.5 rounded-xl bg-primary-container hover:bg-primary text-on-primary text-xs font-bold inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap"
            >
              <Shield className="w-4 h-4" />
              <span>{teacher.headRoleLabel || 'Head of Institute'}</span>
            </Link>
          )}
          <button
            type="button"
            onClick={() => onNavigate('attendance')}
            className="min-h-[44px] flex-1 sm:flex-none px-4 py-2.5 rounded-xl bg-secondary hover:bg-secondary/90 text-white text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
          >
            <CalendarCheck className="w-4 h-4" />
            <span>Take Attendance</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('marks')}
            className="min-h-[44px] flex-1 sm:flex-none px-4 py-2.5 rounded-xl bg-surface-container-low hover:bg-surface-container border border-outline-variant/35 text-on-surface text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer transition-colors"
          >
            <ClipboardEdit className="w-4 h-4" />
            <span>Enter Marks</span>
          </button>
        </div>
      </section>

      {/* Compact Metrics Strip */}
      <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
        <button
          type="button"
          onClick={() => onNavigate('routine')}
          className="text-left rounded-2xl bg-white border border-outline-variant/25 p-4 hover:border-secondary/40 transition-colors cursor-pointer"
        >
          <div className="text-xs text-on-surface-variant">Today&apos;s Classes</div>
          <div className="text-2xl font-bold text-on-surface tabular-nums mt-1">
            {todaysPeriods.length}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('attendance')}
          className="text-left rounded-2xl bg-white border border-outline-variant/25 p-4 hover:border-secondary/40 transition-colors cursor-pointer"
        >
          <div className="text-xs text-on-surface-variant">Assigned Classes</div>
          <div className="text-2xl font-bold text-on-surface tabular-nums mt-1">
            {assignedClassCount}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('marks')}
          className="text-left rounded-2xl bg-white border border-outline-variant/25 p-4 hover:border-secondary/40 transition-colors cursor-pointer"
        >
          <div className="text-xs text-on-surface-variant">Active Mark Duties</div>
          <div className="text-2xl font-bold text-on-surface tabular-nums mt-1">
            {markAssignmentsCount}
          </div>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('notices')}
          className="text-left rounded-2xl bg-white border border-outline-variant/25 p-4 hover:border-secondary/40 transition-colors cursor-pointer"
        >
          <div className="text-xs text-on-surface-variant">Circulars &amp; Notices</div>
          <div className="text-2xl font-bold text-on-surface tabular-nums mt-1">
            {notices.length}
          </div>
        </button>
      </section>

      {/* My Roll Call Today Strip */}
      {myAttStatus && (myAttStatus.totalSlots > 0 || myAttStatus.isHolidayToday) && (
        <section className="rounded-2xl bg-white border border-outline-variant/25 p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2 text-xs font-bold text-on-surface">
              <CalendarCheck className="w-4 h-4 text-secondary shrink-0" />
              <span>My Roll Call Today</span>
              <span className="text-[11px] font-semibold text-on-surface-variant tabular-nums">
                {myAttStatus.isHolidayToday
                  ? 'Official Holiday (Locked)'
                  : `${myAttStatus.submittedSlots}/${myAttStatus.totalSlots} submitted`}
              </span>
            </div>
            {!myAttStatus.isHolidayToday && myAttStatus.slots.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {myAttStatus.slots.slice(0, 5).map((sl) => (
                  <span
                    key={`${sl.className}-${sl.sectionName}-${sl.shift}-${sl.periodKey}`}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-lg border text-[11px] font-semibold ${
                      sl.isSubmitted
                        ? 'bg-emerald-50 text-emerald-800 border-emerald-200'
                        : 'bg-amber-50 text-amber-900 border-amber-200'
                    }`}
                  >
                    {sl.isSubmitted ? (
                      <CheckCircle2 className="w-3 h-3" />
                    ) : (
                      <Clock className="w-3 h-3" />
                    )}
                    {sl.className} {sl.sectionName}
                    {sl.attendanceMode === 'period' ? ` · ${sl.periodLabel}` : ''}
                    {sl.proxyTeacherName ? ' (Proxy)' : ''}
                  </span>
                ))}
              </div>
            )}
          </div>
          <button
            type="button"
            onClick={() => onNavigate('attendance')}
            className="min-h-[38px] px-3.5 rounded-xl bg-surface-container-low hover:bg-surface-container border border-outline-variant/30 text-xs font-bold text-on-surface inline-flex items-center justify-center gap-1 shrink-0 cursor-pointer"
          >
            <span>Open Roll Call</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </section>
      )}

      {/* Main Two-Column Content */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Today's Teaching Schedule */}
        <section className="lg:col-span-7 rounded-3xl bg-white border border-outline-variant/25 overflow-hidden">
          <div className="px-5 py-4 border-b border-outline-variant/15 flex items-center justify-between gap-2">
            <div>
              <h2 className="text-sm font-bold text-on-surface">Today&apos;s Schedule</h2>
              <p className="text-xs text-on-surface-variant">{today.weekday} · {schoolName}</p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('routine')}
              className="text-xs font-semibold text-secondary hover:underline inline-flex items-center gap-0.5 cursor-pointer"
            >
              <span>Full Routine</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          {todaysPeriods.length === 0 ? (
            <div className="p-8 text-center space-y-1.5">
              <Clock className="w-6 h-6 text-on-surface-variant/50 mx-auto" />
              <p className="text-sm font-semibold text-on-surface">No classes scheduled today</p>
              <p className="text-xs text-on-surface-variant">
                Open Full Routine to view your weekly timetable or examination duties.
              </p>
            </div>
          ) : (
            <div className="divide-y divide-outline-variant/15">
              {todaysPeriods.map((item) => (
                <div
                  key={item.key}
                  className="px-5 py-3.5 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-on-surface truncate">
                      {item.subjectName}
                    </p>
                    <p className="text-xs text-on-surface-variant truncate mt-0.5">
                      {item.className} · Section {item.sectionName}
                      {item.room ? ` · Room ${item.room}` : ''}
                    </p>
                  </div>
                  <div className="text-right shrink-0">
                    <p className="text-xs font-semibold text-on-surface tabular-nums">
                      {formatTime12h(item.time)}
                    </p>
                    <p className="text-[11px] text-on-surface-variant">
                      {item.period} · {item.shift}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Quick Actions & Latest Notices */}
        <div className="lg:col-span-5 space-y-5">
          {/* Quick Shortcuts */}
          <section className="rounded-3xl bg-white border border-outline-variant/25 divide-y divide-outline-variant/15 overflow-hidden">
            <button
              type="button"
              onClick={() => onNavigate('attendance')}
              className="w-full min-h-[56px] px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-surface-container-low/50 text-left cursor-pointer transition-colors"
            >
              <div className="flex items-center gap-3 min-w-0">
                <CalendarCheck className="w-4 h-4 text-secondary shrink-0" />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-on-surface">Daily Attendance</p>
                  <p className="text-xs text-on-surface-variant truncate">
                    Quick roll call &amp; absent SMS alerts
                  </p>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-on-surface-variant shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => onNavigate('marks')}
              className="w-full min-h-[56px] px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-surface-container-low/50 text-left cursor-pointer transition-colors"
            >
              <div className="flex items-center gap-3 min-w-0">
                <GraduationCap className="w-4 h-4 text-primary-container shrink-0" />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-on-surface">Exam Mark Entry</p>
                  <p className="text-xs text-on-surface-variant truncate">
                    Manual entry or Excel bulk upload
                  </p>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-on-surface-variant shrink-0" />
            </button>

            <button
              type="button"
              onClick={() => onNavigate('profile')}
              className="w-full min-h-[56px] px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-surface-container-low/50 text-left cursor-pointer transition-colors"
            >
              <div className="flex items-center gap-3 min-w-0">
                <User className="w-4 h-4 text-on-surface-variant shrink-0" />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-on-surface">My Profile &amp; Signature</p>
                  <p className="text-xs text-on-surface-variant truncate">
                    Update photo, contact &amp; credentials
                  </p>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-on-surface-variant shrink-0" />
            </button>

            <button
              type="button"
              onClick={onOpenPasswordModal}
              className="w-full min-h-[56px] px-5 py-3.5 flex items-center justify-between gap-3 hover:bg-surface-container-low/50 text-left cursor-pointer transition-colors"
            >
              <div className="flex items-center gap-3 min-w-0">
                <KeyRound className="w-4 h-4 text-on-surface-variant shrink-0" />
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-on-surface">Change Login PIN</p>
                  <p className="text-xs text-on-surface-variant truncate">
                    Keep your faculty account secure
                  </p>
                </div>
              </div>
              <ChevronRight className="w-4 h-4 text-on-surface-variant shrink-0" />
            </button>
          </section>

          {/* Latest Notices */}
          <section className="rounded-3xl bg-white border border-outline-variant/25 overflow-hidden">
            <div className="px-5 py-4 border-b border-outline-variant/15 flex items-center justify-between gap-2">
              <div className="flex items-center gap-2">
                <Bell className="w-4 h-4 text-primary-container" />
                <h2 className="text-sm font-bold text-on-surface">Recent Notices</h2>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('notices')}
                className="text-xs font-semibold text-secondary hover:underline cursor-pointer"
              >
                View all
              </button>
            </div>

            {latestNotices.length === 0 ? (
              <div className="p-6 text-center text-xs text-on-surface-variant">
                No notices posted yet.
              </div>
            ) : (
              <div className="divide-y divide-outline-variant/15">
                {latestNotices.map((n) => (
                  <button
                    key={n.id}
                    type="button"
                    onClick={() => onNavigate('notices')}
                    className="w-full px-5 py-3 text-left hover:bg-surface-container-low/40 transition-colors cursor-pointer"
                  >
                    <p className="text-xs font-semibold text-on-surface line-clamp-1">
                      {n.title}
                    </p>
                    <p className="text-[11px] text-on-surface-variant mt-0.5">
                      {n.category || 'Circular'} · {formatDateDDMMYYYY(n.publishDate)}
                    </p>
                  </button>
                ))}
              </div>
            )}
          </section>
        </div>
      </div>
    </div>
  );
}
