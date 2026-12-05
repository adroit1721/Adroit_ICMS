import {
  CMSConfig,
  Exam,
  ExamResultRecord,
  MailMergeDocTemplate,
  Student,
  StudentMarksheetMeta,
} from './types';

export interface MailMergeTokenDef {
  token: string;
  hashAlias: string;
  label: string;
  group: 'Institution' | 'Student' | 'Exam & Tabulation';
  sample: string;
}

export const MAIL_MERGE_TOKENS: MailMergeTokenDef[] = [
  // Institution
  { token: '{{schoolName}}', hashAlias: '#school_name', label: 'School Name', group: 'Institution', sample: 'Pioneer Model High School' },
  { token: '{{eiin}}', hashAlias: '#eiin', label: 'EIIN Code', group: 'Institution', sample: '108412' },
  { token: '{{boardCode}}', hashAlias: '#board_code', label: 'Education Board', group: 'Institution', sample: 'Dhaka Board' },
  { token: '{{schoolAddress}}', hashAlias: '#school_address', label: 'Campus Address', group: 'Institution', sample: 'Main Campus Road' },
  { token: '{{schoolPhone}}', hashAlias: '#school_phone', label: 'Campus Phone', group: 'Institution', sample: '+880 1700-000000' },
  { token: '{{principalName}}', hashAlias: '#principal_name', label: 'Principal Name', group: 'Institution', sample: 'Head of Institution' },
  { token: '{{principalTitle}}', hashAlias: '#principal_title', label: 'Principal Title', group: 'Institution', sample: 'Principal' },

  // Student Directory
  { token: '{{studentName}}', hashAlias: '#student_name', label: 'Student Name', group: 'Student', sample: 'Ayaan Rahman' },
  { token: '{{banglaName}}', hashAlias: '#bangla_name', label: 'Bangla Name', group: 'Student', sample: 'আয়ান রহমান' },
  { token: '{{systemId}}', hashAlias: '#system_id', label: 'System ID', group: 'Student', sample: 'STU-2026-001' },
  { token: '{{rollNumber}}', hashAlias: '#roll', label: 'Roll Number', group: 'Student', sample: '01' },
  { token: '{{registrationNumber}}', hashAlias: '#reg_no', label: 'Board Reg No.', group: 'Student', sample: '1910248832' },
  { token: '{{className}}', hashAlias: '#class', label: 'Class', group: 'Student', sample: 'Class 10' },
  { token: '{{sectionName}}', hashAlias: '#section', label: 'Section', group: 'Student', sample: 'A' },
  { token: '{{group}}', hashAlias: '#group', label: 'Academic Group', group: 'Student', sample: 'Science' },
  { token: '{{shift}}', hashAlias: '#shift', label: 'Shift', group: 'Student', sample: 'Morning' },
  { token: '{{academicYear}}', hashAlias: '#session', label: 'Academic Year', group: 'Student', sample: '2026' },
  { token: '{{fatherName}}', hashAlias: '#father_name', label: "Father's Name", group: 'Student', sample: 'Kamrul Hasan' },
  { token: '{{motherName}}', hashAlias: '#mother_name', label: "Mother's Name", group: 'Student', sample: 'Farhana Begum' },
  { token: '{{dateOfBirth}}', hashAlias: '#dob', label: 'Date of Birth', group: 'Student', sample: '2010-05-14' },
  { token: '{{address}}', hashAlias: '#address', label: 'Student Address', group: 'Student', sample: 'Dhaka' },
  { token: '{{phone}}', hashAlias: '#phone', label: 'Guardian Phone', group: 'Student', sample: '017XXXXXXXX' },

  // Exam & Tabulation
  { token: '{{examTitle}}', hashAlias: '#exam_title', label: 'Exam Title', group: 'Exam & Tabulation', sample: 'Annual Examination 2026' },
  { token: '{{term}}', hashAlias: '#term', label: 'Exam Term', group: 'Exam & Tabulation', sample: 'Annual' },
  { token: '{{totalMarks}}', hashAlias: '#total_marks', label: 'Total Obtained', group: 'Exam & Tabulation', sample: '864' },
  { token: '{{fullMarks}}', hashAlias: '#full_marks', label: 'Full Marks', group: 'Exam & Tabulation', sample: '1000' },
  { token: '{{percentage}}', hashAlias: '#percentage', label: 'Score Percentage', group: 'Exam & Tabulation', sample: '86.4%' },
  { token: '{{gpa}}', hashAlias: '#gpa', label: 'Final GPA', group: 'Exam & Tabulation', sample: '5.00' },
  { token: '{{gpaWithoutFourth}}', hashAlias: '#gpa_core', label: 'GPA (w/o 4th Sub)', group: 'Exam & Tabulation', sample: '4.75' },
  { token: '{{fourthBonus}}', hashAlias: '#gp_above_2', label: 'GP Above 2 (4th)', group: 'Exam & Tabulation', sample: '2.00' },
  { token: '{{finalGrade}}', hashAlias: '#grade', label: 'Letter Grade', group: 'Exam & Tabulation', sample: 'A+' },
  { token: '{{resultStatus}}', hashAlias: '#status', label: 'Pass / Fail Status', group: 'Exam & Tabulation', sample: 'Passed' },
  { token: '{{classRank}}', hashAlias: '#class_rank', label: 'Class Merit Rank', group: 'Exam & Tabulation', sample: '#1' },
  { token: '{{sectionRank}}', hashAlias: '#section_rank', label: 'Section Rank', group: 'Exam & Tabulation', sample: '#1' },
  { token: '{{studentType}}', hashAlias: '#student_type', label: 'Student Type', group: 'Student', sample: 'Regular' },
  { token: '{{attendanceDays}}', hashAlias: '#attendance_days', label: 'Days Present', group: 'Exam & Tabulation', sample: '172' },
  { token: '{{workingDays}}', hashAlias: '#working_days', label: 'Working Days', group: 'Exam & Tabulation', sample: '180' },
  { token: '{{conductGrade}}', hashAlias: '#conduct', label: 'Conduct Grade', group: 'Exam & Tabulation', sample: 'Outstanding' },
  { token: '{{teacherRemark}}', hashAlias: '#remark', label: 'Teacher Remark', group: 'Exam & Tabulation', sample: 'Exemplary academic discipline.' },
  { token: '{{publicationDate}}', hashAlias: '#publish_date', label: 'Publication Date', group: 'Exam & Tabulation', sample: '15 December, 2026' },
  { token: '{{issueDate}}', hashAlias: '#issue_date', label: 'Issue Date', group: 'Exam & Tabulation', sample: new Date().toLocaleDateString() },
];

export type MailMergeContextMap = Record<string, string>;

export function buildMailMergeContext(params: {
  cmsConfig: CMSConfig;
  student?: Student | null;
  exam?: Partial<Exam> | null;
  result?: ExamResultRecord | null;
  marksheetMeta?: StudentMarksheetMeta;
  activeYear?: string;
  signatoryNameOverride?: string;
  signatoryTitleOverride?: string;
}): MailMergeContextMap {
  const {
    cmsConfig,
    student,
    exam,
    result,
    marksheetMeta,
    activeYear,
    signatoryNameOverride,
    signatoryTitleOverride,
  } = params;

  const year = student?.batchCycle || exam?.academicYear || activeYear || String(new Date().getFullYear());
  const fullMarks = result?.totalFullMarks ?? 0;
  const totalMarks = result?.totalMarksObtained ?? 0;
  const pct =
    result?.percentage !== undefined
      ? result.percentage
      : fullMarks > 0
      ? Number(((totalMarks / fullMarks) * 100).toFixed(1))
      : 0;
  const isMarksOnly = result?.gradingMode === 'marks-only';
  const workingDays =
    marksheetMeta?.workingDays ?? exam?.marksheetTemplate?.defaultWorkingDays ?? result?.attendanceTotalDays ?? 180;
  const attendanceDays = marksheetMeta?.daysPresent ?? result?.attendancePresent ?? workingDays;
  const conductGrade = marksheetMeta?.conduct || result?.conductGrade || 'Good';
  const teacherRemark =
    marksheetMeta?.teacherRemark ||
    result?.teacherRemarks ||
    (result?.isPassed ? 'Demonstrated steady academic progress and good conduct.' : 'Requires regular remedial practice.');

  const values: Record<string, string> = {
    schoolName: cmsConfig.schoolName || '',
    eiin: cmsConfig.eiin || '',
    boardCode: cmsConfig.boardCode || '',
    schoolAddress: cmsConfig.address || '',
    schoolPhone: cmsConfig.phone || '',
    principalName: signatoryNameOverride || cmsConfig.principalName || '',
    principalTitle: signatoryTitleOverride || cmsConfig.principalDesignation || 'Principal',

    studentName: student?.fullName || result?.studentName || '',
    banglaName: student?.banglaName || '',
    systemId: student?.systemId || result?.systemId || '',
    rollNumber: String(student?.rollNumber ?? result?.rollNumber ?? ''),
    registrationNumber: student?.registrationNumber || result?.registrationNumber || '',
    className: student?.className || result?.className || '',
    sectionName: student?.sectionName || result?.sectionName || '',
    group: student?.group || result?.group || 'General',
    shift: student?.shift || result?.shift || 'Morning',
    academicYear: year,
    fatherName: student?.fatherName || result?.fatherName || '',
    motherName: student?.motherName || result?.motherName || '',
    dateOfBirth: student?.dateOfBirth || '',
    address: student?.address || '',
    phone: student?.phone || '',

    examTitle: exam?.title || result?.examTitle || 'Examination',
    term: exam?.term || 'Term',
    totalMarks: String(totalMarks),
    fullMarks: String(fullMarks),
    percentage: `${pct}%`,
    gpa: isMarksOnly ? `${pct}%` : result ? result.finalGPA.toFixed(2) : '0.00',
    gpaWithoutFourth: isMarksOnly ? '—' : result ? result.gpaWithoutFourth.toFixed(2) : '0.00',
    fourthBonus: isMarksOnly ? '—' : result ? result.fourthSubjectBonus.toFixed(2) : '0.00',
    finalGrade: result ? result.finalLetterGrade : 'N/A',
    resultStatus: result ? (result.isPassed ? 'Passed' : 'Failed') : 'Pending',
    classRank: marksheetMeta?.meritPositionOverride || (result?.classRank ? `#${result.classRank}` : 'N/A'),
    sectionRank: result?.sectionRank ? `#${result.sectionRank}` : 'N/A',
    studentType: marksheetMeta?.studentType || exam?.marksheetTemplate?.labels?.defaultStudentType || 'Regular',
    attendanceDays: String(attendanceDays),
    workingDays: String(workingDays),
    conductGrade,
    teacherRemark,
    publicationDate:
      exam?.marksheetTemplate?.publicationDate ||
      (exam?.publishedAt ? exam.publishedAt.slice(0, 10) : new Date().toLocaleDateString()),
    issueDate: new Date().toLocaleDateString(),
    publishDate: exam?.publishedAt ? exam.publishedAt.slice(0, 10) : new Date().toLocaleDateString(),
  };

  // Add aliases for #token syntax and shorthand {{roll}} / {{section}}
  const map: MailMergeContextMap = {};
  for (const [k, v] of Object.entries(values)) {
    map[`{{${k}}}`] = v;
  }
  for (const def of MAIL_MERGE_TOKENS) {
    const resolved = map[def.token] ?? '';
    map[def.hashAlias] = resolved;
  }
  map['{{roll}}'] = values.rollNumber;
  map['{{class}}'] = values.className;
  map['{{section}}'] = values.sectionName;
  map['{{grade}}'] = values.finalGrade;
  map['{{session}}'] = values.academicYear;

  return map;
}

export function resolveMailMergeText(
  text: string,
  context: MailMergeContextMap
): string {
  if (!text) return '';
  let out = text;
  // Replace longer keys first so #school_name replaces before #school
  const sortedKeys = Object.keys(context).sort((a, b) => b.length - a.length);
  for (const key of sortedKeys) {
    if (out.includes(key)) {
      out = out.split(key).join(context[key]);
    }
  }
  return out;
}

export const DEFAULT_MAIL_MERGE_TEMPLATES: Record<string, MailMergeDocTemplate> = {
  'transfer-certificate': {
    docType: 'transfer-certificate',
    title: 'Transfer Certificate (T.C.)',
    subtitleTag: 'Official Institutional Leaving Clearance',
    borderStyle: 'classic-double',
    showWatermark: true,
    showQrCode: true,
    bodyParagraphs: [
      'This is to certify that {{studentName}}, son/daughter of {{fatherName}} and {{motherName}}, bearing System ID {{systemId}} and Board Registration {{registrationNumber}}, was a regular student in {{className}} (Section {{sectionName}}), Group {{group}}, Academic Session {{academicYear}}.',
      'His/Her date of birth according to the Admission Register is {{dateOfBirth}}. All tuition, examination, and laboratory dues have been cleared in full.',
      'He/She leaves this institution with an exemplary conduct record. We wish him/her success in future academic endeavors.',
    ],
    footerNote: 'Verify authenticity at the institutional registry office.',
  },
  'character-certificate': {
    docType: 'character-certificate',
    title: 'Character Certificate',
    subtitleTag: 'Recognized Institutional Document',
    borderStyle: 'classic-double',
    showWatermark: true,
    showQrCode: true,
    bodyParagraphs: [
      'This is to certify that {{studentName}}, son/daughter of {{fatherName}} and {{motherName}}, residing at {{address}}, has been known to me as a student of {{className}} (Roll #{{rollNumber}}, Session {{academicYear}}).',
      'During residency at this institution, he/she maintained an exemplary moral character ({{conductGrade}}), demonstrated strict classroom discipline, and never participated in any activity subversive to the state or academic order.',
    ],
    footerNote: 'Issued from the Office of the Head of Institution.',
  },
  testimonial: {
    docType: 'testimonial',
    title: 'Academic Testimonial',
    subtitleTag: 'Official Examination & Character Attestation',
    borderStyle: 'official-seal',
    showWatermark: true,
    showQrCode: true,
    bodyParagraphs: [
      'This is to certify that {{studentName}}, son/daughter of {{fatherName}} and {{motherName}}, bearing Roll #{{rollNumber}} and Registration No. {{registrationNumber}} in {{className}} ({{group}} Group, Session {{academicYear}}), was a diligent student of {{schoolName}}.',
      'He/She appeared at the {{examTitle}} and secured {{totalMarks}}/{{fullMarks}} ({{percentage}}) with GPA {{gpa}} ({{finalGrade}}) and Class Merit Position {{classRank}}.',
      'His/Her conduct and attendance ({{attendanceDays}}/{{workingDays}} days) remained commendable. We wish him/her continued academic distinction.',
    ],
    footerNote: 'Valid with Institutional Seal & Authorized Signatory.',
  },
  'registration-card': {
    docType: 'registration-card',
    title: 'Candidate Registration Card',
    subtitleTag: 'Board & Institutional Registration Verification',
    borderStyle: 'modern-clean',
    showWatermark: true,
    showPhoto: true,
    showQrCode: true,
    bodyParagraphs: [
      'Candidate {{studentName}} ({{banglaName}}) is officially registered for {{className}} · Section {{sectionName}} · {{group}} Group under Academic Session {{academicYear}}.',
      'Assigned System ID: {{systemId}} | Class Roll: #{{rollNumber}} | Board Registration: {{registrationNumber}}.',
    ],
    footerNote: 'Must be presented along with Admit Card inside Examination Hall.',
  },
  'merit-award': {
    docType: 'merit-award',
    title: 'Certificate of Academic Merit',
    subtitleTag: 'Honors & Distinction Award',
    borderStyle: 'official-seal',
    showWatermark: true,
    showQrCode: true,
    bodyParagraphs: [
      'Proudly awarded to {{studentName}} (Roll #{{rollNumber}}, {{className}} · Section {{sectionName}}) in recognition of outstanding scholarly achievement in {{examTitle}}.',
      'Achieving Class Rank {{classRank}} (Section Rank {{sectionRank}}) with Total Score {{totalMarks}}/{{fullMarks}} ({{percentage}}) and Final Grade {{finalGrade}} (GPA {{gpa}}).',
    ],
    footerNote: 'Conferred by the Academic Council & Head of Institution.',
  },
  'custom-template': {
    docType: 'custom-template',
    title: 'Official Institutional Letter / Certificate',
    subtitleTag: 'Custom Visual Layout & Tabular Certificate',
    borderStyle: 'classic-double',
    letterheadStyle: 'classic-centered',
    showWatermark: true,
    showQrCode: true,
    showSeal: false,
    sealText: 'OFFICIAL SEAL',
    bodyParagraphs: [
      'This is to certify that {{studentName}}, son/daughter of {{fatherName}} and {{motherName}}, System ID {{systemId}}, Roll #{{rollNumber}} of {{className}} ({{sectionName}}), Session {{academicYear}}, holds an active academic record at {{schoolName}}.',
      'Use the Visual Letter Builder and Custom N × M Table Composer to format additional statements, clearance tables, or custom schedules.',
    ],
    footerNote: 'Verify authenticity via the institutional registry office.',
  },
};
