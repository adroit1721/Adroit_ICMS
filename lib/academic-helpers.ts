import type {
  AcademicClass,
  AcademicGroup,
  AcademicSessionItem,
  ClassRoutineDay,
  ClassRoutinePeriod,
  CustomSubjectComponent,
  Exam,
  GenderType,
  InstituteRules,
  ParallelRoutineSession,
  ShiftType,
  Student,
  Subject,
  SubjectComponent,
  Teacher,
} from './types';

export function normalizeCycleKey(value?: string | null): string {
  return String(value || '')
    .trim()
    .replace(/[–—]/g, '-')
    .replace(/\s*-\s*/g, '-')
    .toLowerCase();
}

export function isCollegeClassName(className?: string | null): boolean {
  const s = String(className || '').trim();
  if (!s) return false;
  return /(class\s*1[12]\b|hsc|\bxi\b|\bxii\b|eleven|twelve|intermediate)/i.test(s);
}

export function isHscYear2ClassName(className?: string | null): boolean {
  const s = String(className || '').trim();
  if (!s) return false;
  return /(class\s*12\b|hsc\s*(2|ii|2nd|second)|2nd\s*year|\bxii\b|twelve)/i.test(s);
}

export function getWingVisibility(rules?: InstituteRules | null): {
  showSchool: boolean;
  showCollege: boolean;
} {
  if (!rules?.enabledWings) {
    return { showSchool: true, showCollege: true };
  }
  return {
    showSchool: rules.enabledWings.school !== false,
    showCollege: rules.enabledWings.college !== false,
  };
}

export function classMatchesEnabledWings(
  cls: Pick<AcademicClass, 'name'> | string,
  rules?: InstituteRules | null
): boolean {
  const name = typeof cls === 'string' ? cls : cls?.name || '';
  const { showSchool, showCollege } = getWingVisibility(rules);
  if (!showSchool && !showCollege) return true;
  return isCollegeClassName(name) ? showCollege : showSchool;
}

export function getInstituteAcademicSessions(rules?: InstituteRules | null): AcademicSessionItem[] {
  const activeYr = String(rules?.activeAcademicYear || new Date().getFullYear()).trim();
  const rawList = Array.isArray(rules?.academicSessions) ? rules.academicSessions : [];
  const byYear = new Map<string, AcademicSessionItem>();

  for (const item of rawList) {
    const yr = String(item?.year || '').trim();
    if (!yr) continue;
    const isCurrent = yr === activeYr || Boolean(item.isCurrent);
    const isFuture = yr.localeCompare(activeYr, undefined, { numeric: true }) > 0;
    const status = isCurrent ? 'active' : isFuture ? 'upcoming' : 'archived';
    byYear.set(yr, {
      ...item,
      year: yr,
      isCurrent,
      status,
    });
  }

  if (activeYr && !byYear.has(activeYr)) {
    byYear.set(activeYr, {
      year: activeYr,
      isCurrent: true,
      status: 'active',
      description: `Academic Year ${activeYr}`,
    });
  }

  return Array.from(byYear.values()).sort((a, b) =>
    a.year.localeCompare(b.year, undefined, { numeric: true })
  );
}

export function getInstituteCollegeSessions(rules?: InstituteRules | null): AcademicSessionItem[] {
  const y1 = String(rules?.hscYear1Session || rules?.activeCollegeSession || '').trim();
  const y2 = String(rules?.hscYear2Session || '').trim();
  const rawList = Array.isArray(rules?.collegeSessions) ? rules.collegeSessions : [];
  const bySession = new Map<string, AcademicSessionItem>();

  const parseStartYear = (label: string) => {
    const m = label.match(/(\d{4})/);
    return m ? Number(m[1]) : 0;
  };
  const activeMaxStart = Math.max(parseStartYear(y1), parseStartYear(y2));

  const upsert = (label: string, base?: Partial<AcademicSessionItem>) => {
    const clean = String(label || '').trim();
    if (!clean) return;
    const isYr1 = Boolean(y1 && normalizeCycleKey(clean) === normalizeCycleKey(y1));
    const isYr2 = Boolean(y2 && normalizeCycleKey(clean) === normalizeCycleKey(y2));
    const isCurrent = isYr1 || isYr2;
    const startYr = parseStartYear(clean);
    const status: AcademicSessionItem['status'] = isCurrent
      ? 'active'
      : activeMaxStart > 0 && startYr > activeMaxStart
      ? 'upcoming'
      : 'archived';
    const roleDesc =
      isYr1 && isYr2
        ? 'HSC 1st & 2nd Year'
        : isYr1
        ? 'Class 11 • HSC 1st Year'
        : isYr2
        ? 'Class 12 • HSC 2nd Year'
        : base?.description || `HSC Session ${clean}`;
    bySession.set(normalizeCycleKey(clean), {
      year: clean,
      isCurrent,
      status,
      description: roleDesc,
    });
  };

  for (const item of rawList) {
    if (item?.year) upsert(item.year, item);
  }
  if (y2) upsert(y2);
  if (y1) upsert(y1);

  if (bySession.size === 0) {
    const curYear = Number(
      new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka', year: 'numeric' }).format(
        new Date()
      )
    );
    upsert(`${curYear - 1}–${curYear}`);
    upsert(`${curYear}–${curYear + 1}`);
  }

  return Array.from(bySession.values()).sort((a, b) =>
    a.year.localeCompare(b.year, undefined, { numeric: true })
  );
}

export function resolveDefaultBatchCycle(
  className: string,
  rules?: InstituteRules | null,
  clsObj?: Pick<AcademicClass, 'name' | 'activeCycle' | 'intakeYear' | 'cycleType'> | null
): string {
  const explicit = String(clsObj?.activeCycle || clsObj?.intakeYear || '').trim();
  if (explicit) return explicit;
  const currentYearBD = Number(
    new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Dhaka', year: 'numeric' }).format(
      new Date()
    )
  );
  if (isCollegeClassName(className)) {
    if (isHscYear2ClassName(className)) {
      return (
        String(rules?.hscYear2Session || '').trim() ||
        String(rules?.activeCollegeSession || '').trim() ||
        `${currentYearBD - 1}–${currentYearBD}`
      );
    }
    return (
      String(rules?.hscYear1Session || '').trim() ||
      String(rules?.activeCollegeSession || '').trim() ||
      `${currentYearBD}–${currentYearBD + 1}`
    );
  }
  return String(rules?.activeAcademicYear || currentYearBD).trim();
}

export function resolveClassEffectiveCycle(
  cls?: Pick<AcademicClass, 'name' | 'activeCycle' | 'intakeYear' | 'cycleType'> | null,
  rules?: InstituteRules | null
): string {
  if (!cls) return resolveDefaultBatchCycle('', rules, null);
  return resolveDefaultBatchCycle(cls.name, rules, cls);
}

export function findAcademicClassForContext<
  T extends Pick<AcademicClass, 'name'> &
    Partial<Pick<AcademicClass, 'id' | 'order' | 'activeCycle' | 'intakeYear' | 'cycleType'>>,
>(
  classes: T[],
  className?: string | null,
  targetCycle?: string | null,
  rules?: InstituteRules | null
): T | undefined {
  const cleanName = String(className || '').trim().toLowerCase();
  if (!cleanName) return undefined;

  const nameMatches = classes.filter(
    (c) => String(c.name || '').trim().toLowerCase() === cleanName
  );
  if (nameMatches.length === 0) return undefined;
  if (nameMatches.length === 1) return nameMatches[0];

  const desiredKey = normalizeCycleKey(
    targetCycle || resolveDefaultBatchCycle(className || '', rules, null)
  );
  if (desiredKey) {
    const exactCycle = nameMatches.find(
      (c) =>
        normalizeCycleKey(c.activeCycle || c.intakeYear || resolveClassEffectiveCycle(c, rules)) ===
        desiredKey
    );
    if (exactCycle) return exactCycle;
  }

  const fallbackActiveKey = normalizeCycleKey(resolveDefaultBatchCycle(className || '', rules, null));
  if (fallbackActiveKey) {
    const activeMatch = nameMatches.find(
      (c) =>
        normalizeCycleKey(c.activeCycle || c.intakeYear || resolveClassEffectiveCycle(c, rules)) ===
        fallbackActiveKey
    );
    if (activeMatch) return activeMatch;
  }

  return nameMatches[0];
}

export function deduplicateClassesByName<
  T extends Pick<AcademicClass, 'name'> &
    Partial<Pick<AcademicClass, 'id' | 'order' | 'activeCycle' | 'intakeYear' | 'cycleType'>>,
>(
  classes: T[],
  preferredCycle?: string | null,
  rules?: InstituteRules | null
): T[] {
  const byName = new Map<string, T[]>();
  for (const cls of classes) {
    const key = String(cls.name || '').trim().toLowerCase();
    if (!key) continue;
    const arr = byName.get(key) || [];
    arr.push(cls);
    byName.set(key, arr);
  }

  const chosen: T[] = [];
  for (const [, list] of byName.entries()) {
    if (list.length === 1) {
      chosen.push(list[0]);
      continue;
    }
    const desired = preferredCycle
      ? normalizeCycleKey(preferredCycle)
      : normalizeCycleKey(resolveDefaultBatchCycle(list[0].name, rules, null));
    const exact =
      (desired &&
        list.find(
          (c) =>
            normalizeCycleKey(c.activeCycle || c.intakeYear || resolveClassEffectiveCycle(c, rules)) ===
            desired
        )) ||
      list[0];
    chosen.push(exact);
  }

  return chosen.sort((a, b) => {
    const ao = a.order ?? 999;
    const bo = b.order ?? 999;
    if (ao !== bo) return ao - bo;
    return String(a.name || '').localeCompare(String(b.name || ''), undefined, { numeric: true });
  });
}

export function classSupportsGroups(cls?: Partial<AcademicClass> | null): boolean {
  if (!cls) return false;
  if (cls.hasGroups === false) return false;
  if (cls.hasGroups === true) return true;
  return Array.isArray(cls.groups) && cls.groups.some((g) => g !== 'General');
}

export function getClassSelectableGroups(cls?: Partial<AcademicClass> | null): AcademicGroup[] {
  if (!cls || !classSupportsGroups(cls)) return ['General'];
  const nonGeneral = (cls.groups || []).filter((g) => g !== 'General');
  if (nonGeneral.length > 0) return nonGeneral;
  return ['Science', 'Business Studies', 'Humanities'];
}

export function getEffectiveSectionsForClassGroup(
  cls?: Partial<AcademicClass> | null,
  group?: AcademicGroup | 'All' | string | null
): string[] {
  if (!cls) return ['Common'];
  if (cls.hasSections === false) return ['Common'];

  if (
    cls.sectionMode === 'per-group' &&
    group &&
    group !== 'All' &&
    cls.groupSections &&
    Array.isArray(cls.groupSections[group as AcademicGroup]) &&
    cls.groupSections[group as AcademicGroup]!.length > 0
  ) {
    return cls.groupSections[group as AcademicGroup]!;
  }

  if (Array.isArray(cls.sections) && cls.sections.length > 0) {
    return cls.sections;
  }
  return ['Common'];
}

export function isSingleBatchCohort(sections?: string[] | null): boolean {
  if (!sections || sections.length === 0) return true;
  return sections.length === 1 && sections[0] === 'Common';
}

export function formatGroupSectionDisplay(
  group?: AcademicGroup | string | null,
  sectionName?: string | null
): string {
  const cleanGrp = String(group || '').trim();
  const cleanSec = String(sectionName || '').trim();
  const showGrp = Boolean(cleanGrp && cleanGrp !== 'General' && cleanGrp !== 'All');
  const showSec = Boolean(cleanSec && cleanSec !== 'Common' && cleanSec !== 'ALL');

  if (showGrp && showSec) return `${cleanGrp} · Section ${cleanSec}`;
  if (showGrp) return cleanGrp;
  if (showSec) return `Section ${cleanSec}`;
  return 'Combined';
}

export function formatInstituteSessionBanner(rules?: InstituteRules | null): string {
  const { showSchool, showCollege } = getWingVisibility(rules);
  const schoolYr = String(rules?.activeAcademicYear || new Date().getFullYear()).trim();
  const collegeSess = String(
    rules?.hscYear1Session || rules?.activeCollegeSession || `${schoolYr}–${Number(schoolYr) + 1 || ''}`
  ).trim();

  if (showSchool && showCollege) {
    return `Academic Year ${schoolYr} · College Session ${collegeSess}`;
  }
  if (showCollege) {
    return `College Session ${collegeSess}`;
  }
  return `Academic Year ${schoolYr}`;
}

export function formatDateDDMMYYYY(raw?: string | Date | null): string {
  if (!raw) return '—';
  if (raw instanceof Date) {
    if (Number.isNaN(raw.getTime())) return '—';
    const d = String(raw.getDate()).padStart(2, '0');
    const m = String(raw.getMonth() + 1).padStart(2, '0');
    const y = raw.getFullYear();
    return `${d}-${m}-${y}`;
  }
  const s = String(raw).trim();
  if (!s) return '—';
  const isoMatch = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (isoMatch) {
    return `${isoMatch[3].padStart(2, '0')}-${isoMatch[2].padStart(2, '0')}-${isoMatch[1]}`;
  }
  const dmyMatch = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
  if (dmyMatch) {
    return `${dmyMatch[1].padStart(2, '0')}-${dmyMatch[2].padStart(2, '0')}-${dmyMatch[3]}`;
  }
  const parsed = new Date(s);
  if (!Number.isNaN(parsed.getTime())) {
    const d = String(parsed.getDate()).padStart(2, '0');
    const m = String(parsed.getMonth() + 1).padStart(2, '0');
    const y = parsed.getFullYear();
    return `${d}-${m}-${y}`;
  }
  return s;
}

export function toTimeInput24h(raw?: string | null): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  const match24 = s.match(/^(\d{1,2}):(\d{2})$/);
  if (match24) {
    const hh = Math.min(23, Math.max(0, Number(match24[1])));
    const mm = Math.min(59, Math.max(0, Number(match24[2])));
    return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  }
  const match12 = s.match(/^(\d{1,2}):(\d{2})\s*(AM|PM)$/i);
  if (match12) {
    let hh = Number(match12[1]);
    const mm = Math.min(59, Math.max(0, Number(match12[2])));
    const mer = match12[3].toUpperCase();
    if (mer === 'PM' && hh < 12) hh += 12;
    if (mer === 'AM' && hh === 12) hh = 0;
    return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}`;
  }
  return '';
}

export function formatTime12h(raw?: string | null): string {
  const s = String(raw || '').trim();
  if (!s) return '';
  if (/\b(AM|PM)\b/i.test(s)) return s;
  const match24 = s.match(/^(\d{1,2}):(\d{2})$/);
  if (!match24) return s;
  const h24 = Number(match24[1]);
  const mm = match24[2];
  const mer = h24 >= 12 ? 'PM' : 'AM';
  const h12 = h24 % 12 === 0 ? 12 : h24 % 12;
  return `${String(h12).padStart(2, '0')}:${mm} ${mer}`;
}

export function getSubjectGroups(sub: Pick<Subject, 'group' | 'applicableGroups'>): AcademicGroup[] {
  if (Array.isArray(sub.applicableGroups) && sub.applicableGroups.length > 0) {
    return sub.applicableGroups;
  }
  return [sub.group || 'General'];
}

export function subjectAppliesToGroup(
  sub: Pick<Subject, 'group' | 'applicableGroups'>,
  group?: AcademicGroup | 'All' | string | null
): boolean {
  if (!group || group === 'All') return true;
  const groups = getSubjectGroups(sub);
  if (groups.includes('General')) return true;
  return groups.includes(group as AcademicGroup);
}

export function formatSubjectGroupsLabel(
  sub: Pick<Subject, 'group' | 'applicableGroups'>
): string {
  const groups = getSubjectGroups(sub);
  if (groups.includes('General')) return 'All Groups';
  return groups
    .map((g) => (g === 'Business Studies' ? 'Business' : g))
    .join(', ');
}

export function isStudentGenderEligibleForSubject(
  sub: Pick<Subject, 'genderRestriction'>,
  gender?: GenderType | string | null
): boolean {
  if (sub.genderRestriction === 'Female') {
    return gender === 'Female';
  }
  return true;
}

export function sortSubjectsByOrder<T extends Pick<Subject, 'order' | 'code' | 'name'>>(
  subjects: T[]
): T[] {
  return [...subjects].sort((a, b) => {
    const ao = a.order ?? 9999;
    const bo = b.order ?? 9999;
    if (ao !== bo) return ao - bo;
    const codeCmp = String(a.code || '').localeCompare(String(b.code || ''), undefined, {
      numeric: true,
    });
    if (codeCmp !== 0) return codeCmp;
    return String(a.name || '').localeCompare(String(b.name || ''));
  });
}

export function subjectAppliesToStudent(
  sub: Subject,
  student: Pick<
    Student,
    | 'className'
    | 'group'
    | 'religionGroup'
    | 'gender'
    | 'electiveSubjectIds'
    | 'optionalFourthSubjectId'
  >,
  opts?: { hasExistingMark?: boolean }
): boolean {
  if (opts?.hasExistingMark) return true;
  if (sub.classLevel !== student.className) return false;
  if (!subjectAppliesToGroup(sub, student.group)) return false;
  if (!isStudentGenderEligibleForSubject(sub, student.gender)) return false;

  if (sub.religionRestriction) {
    return sub.religionRestriction === student.religionGroup;
  }

  if (sub.isCompulsory) return true;

  const electives = student.electiveSubjectIds || [];
  if (electives.includes(sub.id)) return true;
  if (student.optionalFourthSubjectId === sub.id) return true;

  return false;
}

export function getAutoRoutedSubjectsForStudent(
  subjects: Subject[],
  student: Pick<Student, 'className' | 'group' | 'religionGroup' | 'gender'>
): Subject[] {
  return sortSubjectsByOrder(
    subjects.filter((s) => {
      if (s.classLevel !== student.className) return false;
      if (!subjectAppliesToGroup(s, student.group)) return false;
      if (!isStudentGenderEligibleForSubject(s, student.gender)) return false;
      if (s.religionRestriction) {
        return s.religionRestriction === student.religionGroup;
      }
      return Boolean(s.isCompulsory);
    })
  );
}

export function getEligibleMainElectivePool(
  classLevel: string,
  group: AcademicGroup,
  gender: GenderType | undefined,
  subjects: Subject[]
): Subject[] {
  return sortSubjectsByOrder(
    subjects.filter(
      (s) =>
        s.classLevel === classLevel &&
        !s.isCompulsory &&
        !s.excludeFromGpa &&
        !s.religionRestriction &&
        subjectAppliesToGroup(s, group) &&
        isStudentGenderEligibleForSubject(s, gender)
    )
  );
}

export function resolveFourthSubjectId(
  classLevel: string,
  group: AcademicGroup,
  gender: GenderType | undefined,
  subjects: Subject[]
): string | undefined {
  const candidates = sortSubjectsByOrder(
    subjects.filter(
      (s) =>
        s.classLevel === classLevel &&
        s.canBeFourthSubject &&
        !s.isCompulsory &&
        !s.religionRestriction &&
        subjectAppliesToGroup(s, group) &&
        isStudentGenderEligibleForSubject(s, gender)
    )
  );
  return candidates[0]?.id;
}

export function getEffectiveConversionPercent(conversionPercent?: number | null): number {
  const n = Number(conversionPercent);
  if (!Number.isFinite(n) || n <= 0) return 100;
  return Math.min(100, Math.max(1, n));
}

export function roundTo2Decimals(value: number): number {
  const n = Number(value);
  if (!Number.isFinite(n)) return 0;
  const rounded = Math.round((n + Number.EPSILON) * 100) / 100;
  return Object.is(rounded, -0) ? 0 : rounded;
}

export function formatCleanMark(value?: number | string | null): string {
  if (value === null || value === undefined || value === '') return '—';
  const n = Number(value);
  if (!Number.isFinite(n)) return String(value);
  const rounded = roundTo2Decimals(n);
  return rounded.toFixed(2).replace(/\.?0+$/, '');
}

export function isConversionActivePercent(conversionPercent?: number | null): boolean {
  return getEffectiveConversionPercent(conversionPercent) < 100;
}

export function calcConvertedMark(
  rawMarks: number,
  conversionPercent?: number | null
): number {
  const val = Number(rawMarks) || 0;
  const pct = getEffectiveConversionPercent(conversionPercent);
  if (pct === 100) return roundTo2Decimals(val);
  return roundTo2Decimals((val * pct) / 100);
}

export function isSubjectComponentEnabled(comp?: Partial<SubjectComponent> | null): boolean {
  if (!comp) return false;
  if (comp.enabled === false) return false;
  return (Number(comp.fullMarks) || 0) > 0;
}

export function getActiveSubjectCustomComponents(
  sub?: Pick<Subject, 'customComponents'> | null
): CustomSubjectComponent[] {
  if (!sub || !Array.isArray(sub.customComponents)) return [];
  return sub.customComponents.filter(
    (c) => c && c.enabled !== false && (Number(c.fullMarks) || 0) > 0
  );
}

export interface ResolvedSubjectCTConfig {
  enabled: boolean;
  mode: 'subject' | 'legacy-exam' | 'none';
  fullMarks: number;
  passMarks: number;
  conversionPercent: number;
  effectiveFullMarks: number;
  effectivePassMarks: number;
  writtenRatioPercent: number;
}

export function resolveSubjectCTConfig(
  sub: Subject,
  exam?: Pick<Exam, 'enableCT' | 'ctMaxMarks' | 'writtenRatioPercent'> | null
): ResolvedSubjectCTConfig {
  const ctComp = sub?.components?.ct;
  if (ctComp && ctComp.enabled !== false && (Number(ctComp.fullMarks) || 0) > 0) {
    const conv = getEffectiveConversionPercent(ctComp.conversionPercent);
    const fullMarks = Number(ctComp.fullMarks) || 0;
    const passMarks = Number(ctComp.passMarks) || 0;
    return {
      enabled: true,
      mode: 'subject',
      fullMarks,
      passMarks,
      conversionPercent: conv,
      effectiveFullMarks: calcConvertedMark(fullMarks, conv),
      effectivePassMarks: calcConvertedMark(passMarks, conv),
      writtenRatioPercent: 100,
    };
  }

  if (exam?.enableCT) {
    const fullMarks = Number(exam.ctMaxMarks) || 20;
    const writtenRatioPercent = Number(exam.writtenRatioPercent) || 80;
    return {
      enabled: true,
      mode: 'legacy-exam',
      fullMarks,
      passMarks: 0,
      conversionPercent: 100,
      effectiveFullMarks: fullMarks,
      effectivePassMarks: 0,
      writtenRatioPercent,
    };
  }

  return {
    enabled: false,
    mode: 'none',
    fullMarks: 0,
    passMarks: 0,
    conversionPercent: 100,
    effectiveFullMarks: 0,
    effectivePassMarks: 0,
    writtenRatioPercent: 100,
  };
}

export function computeSubjectMarksTotals(
  components: Subject['components'],
  customComponents?: CustomSubjectComponent[]
): { totalFullMarks: number; totalPassMarks: number } {
  let totalFullMarks = 0;
  let totalPassMarks = 0;

  const stdHeads = [components.cq, components.mcq, components.practical, components.ct];
  for (const head of stdHeads) {
    if (!isSubjectComponentEnabled(head) || !head) continue;
    totalFullMarks += calcConvertedMark(head.fullMarks, head.conversionPercent);
    totalPassMarks += calcConvertedMark(head.passMarks, head.conversionPercent);
  }

  if (Array.isArray(customComponents)) {
    for (const c of customComponents) {
      if (!c || c.enabled === false || (Number(c.fullMarks) || 0) <= 0) continue;
      totalFullMarks += calcConvertedMark(c.fullMarks, c.conversionPercent);
      totalPassMarks += calcConvertedMark(c.passMarks, c.conversionPercent);
    }
  }

  return {
    totalFullMarks: Math.round(totalFullMarks * 100) / 100,
    totalPassMarks: Math.round(totalPassMarks * 100) / 100,
  };
}

export function getPeriodParallelSessions(
  period?: ClassRoutinePeriod | null
): ParallelRoutineSession[] {
  if (!period || period.isBreak) return [];
  if (Array.isArray(period.parallelSessions) && period.parallelSessions.length > 0) {
    return period.parallelSessions;
  }
  if (period.isGroupSplit && period.groupSplits) {
    return Object.entries(period.groupSplits)
      .filter(([, val]) => Boolean(val?.subjectName))
      .map(([grp, val], idx) => ({
        id: `legacy-split-${idx}-${grp}`,
        subjectName: val!.subjectName,
        teacherName: val!.teacherName || '',
        room: val!.room,
        targetGroups: [grp as AcademicGroup],
      }));
  }
  if (period.subjectName) {
    return [
      {
        id: 'single-slot',
        subjectName: period.subjectName,
        teacherName: period.teacherName || '',
        room: period.room,
        targetGroups: ['General'],
      },
    ];
  }
  return [];
}

export function resolveRoutineDayRow(
  routines: ClassRoutineDay[],
  className: string,
  group: AcademicGroup | 'All' | undefined,
  sectionName: string,
  shift: ShiftType,
  day: string
): ClassRoutineDay | undefined {
  const dayNorm = day.trim().toLowerCase();
  const candidates = routines.filter(
    (r) =>
      r.className === className &&
      r.shift === shift &&
      r.day.trim().toLowerCase() === dayNorm
  );
  if (candidates.length === 0) return undefined;

  const exactSectionAndGroup = candidates.find(
    (r) =>
      r.sectionName === sectionName &&
      ((group && r.group === group) || (!group && (!r.group || r.group === 'All')))
  );
  if (exactSectionAndGroup) return exactSectionAndGroup;

  const exactSectionAnyGroup = candidates.find(
    (r) => r.sectionName === sectionName && (!r.group || r.group === 'All' || r.group === 'General')
  );
  if (exactSectionAnyGroup) return exactSectionAnyGroup;

  const commonSectionGroup = candidates.find(
    (r) => r.sectionName === 'Common' && (!group || !r.group || r.group === 'All' || r.group === group)
  );
  if (commonSectionGroup) return commonSectionGroup;

  return candidates.find((r) => r.sectionName === sectionName) || candidates[0];
}

export function resolveRoutinePeriodForGroup(
  period: ClassRoutinePeriod | undefined,
  group: AcademicGroup | 'All'
): ClassRoutinePeriod | undefined {
  if (!period) return undefined;
  if (period.isBreak) return period;

  if (Array.isArray(period.parallelSessions) && period.parallelSessions.length > 0) {
    if (group === 'All') return period;
    const matching = period.parallelSessions.filter(
      (ps) =>
        ps.targetGroups.length === 0 ||
        ps.targetGroups.includes('General') ||
        ps.targetGroups.includes(group)
    );
    if (matching.length === 0) return undefined;
    if (matching.length === 1) {
      return {
        ...period,
        subjectName: matching[0].subjectName,
        teacherName: matching[0].teacherName,
        room: matching[0].room || period.room,
        parallelSessions: matching,
      };
    }
    return {
      ...period,
      parallelSessions: matching,
    };
  }

  if (period.isGroupSplit && period.groupSplits && group !== 'All') {
    const split = period.groupSplits[group] || period.groupSplits.General;
    if (!split || !split.subjectName) return undefined;
    return {
      ...period,
      subjectName: split.subjectName,
      teacherName: split.teacherName,
      room: split.room || period.room,
    };
  }

  return period;
}

export function resolveRoutinePeriodForStudent(
  period: ClassRoutinePeriod | undefined,
  student: Pick<
    Student,
    'className' | 'group' | 'religionGroup' | 'gender' | 'electiveSubjectIds' | 'optionalFourthSubjectId'
  >,
  subjects: Subject[]
): ClassRoutinePeriod | undefined {
  if (!period) return undefined;
  if (period.isBreak) return period;

  if (Array.isArray(period.parallelSessions) && period.parallelSessions.length > 0) {
    const groupMatches = period.parallelSessions.filter(
      (ps) =>
        ps.targetGroups.length === 0 ||
        ps.targetGroups.includes('General') ||
        ps.targetGroups.includes(student.group)
    );
    if (groupMatches.length === 0) return undefined;

    const studentSubjectNames = new Set(
      subjects
        .filter((sub) => subjectAppliesToStudent(sub, student))
        .map((sub) => sub.name.trim().toLowerCase())
    );

    const exactPersonal =
      groupMatches.find(
        (ps) =>
          (!ps.religionFilter || ps.religionFilter === student.religionGroup) &&
          studentSubjectNames.has(ps.subjectName.trim().toLowerCase())
      ) ||
      groupMatches.find((ps) => {
        if (ps.religionFilter && ps.religionFilter !== student.religionGroup) return false;
        if (ps.onlyEnrolledStudents) {
          return studentSubjectNames.has(ps.subjectName.trim().toLowerCase());
        }
        return true;
      });

    if (!exactPersonal) return undefined;
    return {
      ...period,
      subjectName: exactPersonal.subjectName,
      teacherName: exactPersonal.teacherName,
      room: exactPersonal.room || period.room,
    };
  }

  return resolveRoutinePeriodForGroup(period, student.group);
}

export function getStudentEffectiveExaminer(
  exam: Exam,
  teachers: Teacher[],
  className: string,
  sectionName: string,
  subjectId: string,
  group?: AcademicGroup | 'All'
): Teacher | undefined {
  const assignments = exam.examinerAssignments || [];
  const exact = assignments.find(
    (a) =>
      a.className === className &&
      a.subjectId === subjectId &&
      (a.sectionName === sectionName || a.sectionName === 'Common' || sectionName === 'ALL') &&
      (!a.group || a.group === 'All' || !group || group === 'All' || a.group === group)
  );
  if (exact) {
    return teachers.find((t) => t.id === exact.teacherId);
  }
  const routineMatch = (exam.examRoutine || []).find(
    (r) =>
      r.className === className &&
      r.subjectId === subjectId &&
      (!r.sectionName || r.sectionName === sectionName || r.sectionName === 'Common')
  );
  if (routineMatch?.inspectorTeacherId) {
    return teachers.find((t) => t.id === routineMatch.inspectorTeacherId);
  }
  return undefined;
}

export function getAvailableAdmissionSessions(
  rules?: InstituteRules,
  intakeAnn?: { targetAcademicYear?: string },
  extraYears: Array<string | undefined> = []
): AcademicSessionItem[] {
  const base = getInstituteAcademicSessions(rules);
  const byYear = new Map<string, AcademicSessionItem>();
  for (const s of base) {
    const yr = String(s.year || '').trim();
    if (yr) byYear.set(yr, { ...s, year: yr });
  }
  const candidates = [
    rules?.activeAcademicYear,
    intakeAnn?.targetAcademicYear,
    ...extraYears,
  ];
  for (const raw of candidates) {
    const yr = String(raw || '').trim();
    if (!yr || byYear.has(yr)) continue;
    byYear.set(yr, {
      year: yr,
      isCurrent: yr === rules?.activeAcademicYear,
      status: yr === intakeAnn?.targetAcademicYear ? 'upcoming' : 'active',
      description: `Academic Year ${yr}`,
    });
  }
  return Array.from(byYear.values()).sort((a, b) =>
    a.year.localeCompare(b.year, undefined, { numeric: true })
  );
}

export function resolveClassForAdmissionSession<
  T extends Pick<AcademicClass, 'id' | 'name'> &
    Partial<Pick<AcademicClass, 'order' | 'activeCycle' | 'intakeYear' | 'cycleType'>>,
>(
  classes: T[],
  className: string,
  targetAcademicYear?: string,
  rules?: InstituteRules
): T | undefined {
  return findAcademicClassForContext(classes, className, targetAcademicYear, rules);
}

export interface ResolvedSignatoryDisplay {
  name: string;
  designation: string;
  signatureImageUrl?: string;
  showSchoolSeal: boolean;
}

export function resolveAdmissionSignatory(
  formConfig:
    | {
        signatoryName?: string;
        signatoryTitle?: string;
        signatories?: {
          applicationForm?: {
            designationPreset?: string;
            customDesignation?: string;
            personName?: string;
            showSchoolSeal?: boolean;
            signatureImageUrl?: string;
          };
          admitCard?: {
            designationPreset?: string;
            customDesignation?: string;
            personName?: string;
            showSchoolSeal?: boolean;
            signatureImageUrl?: string;
          };
          paymentReceipt?: {
            designationPreset?: string;
            customDesignation?: string;
            personName?: string;
            showSchoolSeal?: boolean;
            signatureImageUrl?: string;
          };
        };
      }
    | undefined,
  docType: 'applicationForm' | 'admitCard' | 'paymentReceipt',
  cmsConfig?: { principalName?: string; principalDesignation?: string }
): ResolvedSignatoryDisplay {
  const slot = formConfig?.signatories?.[docType];
  if (slot) {
    const preset = slot.designationPreset || 'Principal';
    const designation =
      preset === 'Custom'
        ? (slot.customDesignation || '').trim() || 'Authorized Signatory'
        : preset;
    const defaultName =
      docType === 'paymentReceipt'
        ? 'Accounts & Cash Counter'
        : formConfig?.signatoryName || cmsConfig?.principalName || 'Head of Institution';
    return {
      name: (slot.personName || '').trim() || defaultName,
      designation,
      signatureImageUrl: slot.signatureImageUrl?.trim() || undefined,
      showSchoolSeal: slot.showSchoolSeal ?? docType !== 'paymentReceipt',
    };
  }

  if (docType === 'admitCard') {
    return {
      name: formConfig?.signatoryName || cmsConfig?.principalName || 'Head of Institution',
      designation: formConfig?.signatoryTitle || 'Convener / Principal',
      showSchoolSeal: true,
    };
  }

  if (docType === 'paymentReceipt') {
    return {
      name: 'Authorized Cashier',
      designation: formConfig?.signatoryTitle || 'Accounts Office',
      showSchoolSeal: false,
    };
  }

  return {
    name: formConfig?.signatoryName || cmsConfig?.principalName || 'Principal',
    designation: formConfig?.signatoryTitle || cmsConfig?.principalDesignation || 'Head of Institution',
    showSchoolSeal: true,
  };
}
