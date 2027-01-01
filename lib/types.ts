export type ReligionGroup = 'Islam' | 'Hinduism' | 'Buddhism' | 'Christianity' | 'Other';
export type AcademicGroup = 'Science' | 'Humanities' | 'Business Studies' | 'General';
export type ShiftType = 'Morning' | 'Day';
export type GenderType = 'Male' | 'Female' | 'Other';
export type SubjectGenderRestriction = 'All' | 'Female';

export type HeaderLayoutStyle = 'classic-centered' | 'compact-split' | 'minimal-bar';

export interface NavbarSubMenuItem {
  id: string;
  label: string;
  href: string;
  description: string;
  icon: string;
}

export interface NavbarMenuItem {
  id: string;
  label: string;
  href: string;
  icon?: string;
  visible: boolean;
  children?: NavbarSubMenuItem[];
}

export interface LeadershipCard {
  id: string;
  sectionTitle: string;
  name: string;
  designation: string;
  subDesignation: string;
  honoraryBadge: string;
  photoUrl: string;
  photoPublicId?: string;
  quote: string;
  speech: string;
  visible: boolean;
}

export interface CommitteeMember {
  id: string;
  name: string;
  designation: string;
  mobile: string;
  email: string;
  category?: string;
}

export interface CustomAboutSection {
  id: string;
  title: string;
  subtitle: string;
  description: string;
  visible: boolean;
  members: CommitteeMember[];
}

export interface AlumniChapterItem {
  id: string;
  name: string;
  batch: string;
  achievement: string;
}

export interface FooterLinkItem {
  id: string;
  label: string;
  href: string;
  icon: string;
}

export interface FooterColumn {
  id: string;
  title: string;
  links: FooterLinkItem[];
}

export interface CustomTableCellSchema {
  id: string;
  content: string;
  isHeader?: boolean;
  rowSpan?: number;
  colSpan?: number;
  hidden?: boolean;
  align?: 'left' | 'center' | 'right';
  bold?: boolean;
}

export interface CustomTableBlockSchema {
  id: string;
  title?: string;
  placement:
    | 'below-header'
    | 'above-table'
    | 'below-summary'
    | 'above-signatures'
    | 'before-body'
    | 'after-body';
  rows: CustomTableCellSchema[][];
  bordered?: boolean;
  compact?: boolean;
  headerBgColor?: string;
}

export interface BioTableCellSchema {
  id: string;
  label: string;
  valueTemplate: string;
  colSpan?: number;
  align?: 'left' | 'center' | 'right';
  bold?: boolean;
}

export interface BioTableRowSchema {
  id: string;
  cells: BioTableCellSchema[];
}

export interface LetterParagraphBlock {
  id: string;
  text: string;
  align?: 'left' | 'center' | 'right' | 'justify';
  fontSizePx?: number;
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
}

export interface NamedMarksheetPreset {
  id: string;
  name: string;
  description?: string;
  template: MarksheetTemplate;
  updatedAt: string;
}

export interface NamedDocumentPreset {
  id: string;
  name: string;
  docType: string;
  template: MailMergeDocTemplate;
  updatedAt: string;
}

export interface CustomExamReportConfig {
  reportTitle: string;
  reportSubtitle?: string;
  filterClass: string;
  filterGroup: string;
  filterSection: string;
  statusFilter: 'all' | 'passed' | 'failed' | 'absent';
  sortBy: 'roll' | 'merit' | 'marks-desc' | 'name' | 'class-group-section-roll';
  topLimit?: number | null;
  selectedColumns: string[];
  includeSubjectBreakdownMode?: 'none' | 'marks' | 'marks-and-grade';
  paperSize: 'a4' | 'legal' | 'letter';
  orientation: 'portrait' | 'landscape';
  includeHeader?: boolean;
  includeSignatories?: boolean;
  includeSummaryStrip?: boolean;
}

export interface NamedExamReportPreset {
  id: string;
  name: string;
  description?: string;
  config: CustomExamReportConfig;
  updatedAt: string;
}

export type SiteLoaderMode = 'preset' | 'custom-media' | 'custom-html';

export type SiteLoaderPresetId = 'crest-pulse' | 'crest-orbit' | 'rajabari-layered';

export type SiteLoaderMediaKind = 'image' | 'lottie';

export type SiteLoaderFrequency = 'session' | 'always';

export type SiteLoaderHtmlRenderMode = 'sandbox' | 'extracted-layers';

export interface ExtractedLoaderLayer {
  id: string;
  className: string;
  zIndex: number;
  src: string;
  alt?: string;
  transformOrigin?: string;
  animation?: string;
  opacity?: string;
  filter?: string;
}

export interface ExtractedLoaderPayload {
  aspectRatio: string;
  backgroundColor?: string;
  keyframesCss: string;
  layers: ExtractedLoaderLayer[];
}

export interface SiteLoaderConfig {
  enabled: boolean;
  mode: SiteLoaderMode;
  presetId: SiteLoaderPresetId;
  mediaUrl: string;
  mediaPublicId?: string;
  mediaKind?: SiteLoaderMediaKind;
  mediaFileName?: string;
  customHtmlAssetVersion?: string;
  customHtmlFileName?: string;
  customHtmlRenderMode?: SiteLoaderHtmlRenderMode;
  customHtmlLayerCount?: number;
  backgroundColor: string;
  maxWidthPx: number;
  durationMs: number;
  frequency: SiteLoaderFrequency;
  showSchoolName: boolean;
  taglineText?: string;
  enableOnTeacherPortal?: boolean;
}

export interface CMSConfig {
  schoolName: string;
  siteTitle?: string;
  motto: string;
  crestUrl: string;
  crestPublicId?: string;
  faviconUrl: string;
  faviconPublicId?: string;
  siteLoader?: SiteLoaderConfig;
  eiin: string;
  boardCode: string;
  address: string;
  phone: string;
  email: string;
  cloudinaryCloudName?: string;
  cloudinaryUploadPreset?: string;
  headerLayout?: HeaderLayoutStyle;
  navMenuItems?: NavbarMenuItem[];
  showPrincipalCard?: boolean;
  principalName: string;
  principalDesignation: string;
  principalSubDesignation?: string;
  principalBadge?: string;
  principalPhotoUrl: string;
  principalPhotoPublicId?: string;
  principalQuote: string;
  principalNarrative: string;
  extraLeadershipCards?: LeadershipCard[];
  isAdmissionOpen: boolean;       // Controls glowing emerald pill on Homepage Header
  isResultsPublished: boolean;    // Controls sky-blue pill on Homepage Header
  isEmergencyAlert: boolean;      // Top banner broadcast toggle
  emergencyAlertText?: string;
  isMaintenanceMode: boolean;     // Public website maintenance mode toggle
  aboutContent: string;           // Independent About Page content
  atAGlanceHighlights?: Array<{ id: string; value: string; label: string; subtitle: string }>;
  smcMembers?: CommitteeMember[];
  customAboutSections?: CustomAboutSection[];
  academicsContent: string;       // Independent Academics Page content
  academicsPageConfig?: {
    heading: string;
    showRoutine: boolean;
    showFourthSubjectGuide: boolean;
  };
  alumniPageConfig?: {
    heading: string;
    subtitle: string;
    showRegistrationForm: boolean;
    featuredAlumni: AlumniChapterItem[];
  };
  contactPageConfig?: {
    heading: string;
    officeHours: string;
    mapNote: string;
    showInquiryForm: boolean;
  };
  footerColumns?: FooterColumn[];
  footerTagline?: string;
  copyrightText?: string;
  heroSlides: Array<{
    id: string;
    imageUrl: string;
    imagePublicId?: string;
    title: string;
    subtitle: string;
    badgeText: string;
  }>;
  stats: {
    enrolledStudents: string;
    certifiedFaculty: string;
    alumniNetwork: string;
  };
  documentTemplates?: Record<string, MailMergeDocTemplate>;
  customMarksheetPresets?: NamedMarksheetPreset[];
  customDocumentPresets?: NamedDocumentPreset[];
  customExamReportPresets?: NamedExamReportPreset[];
}

export interface MailMergeDocTemplate {
  docType: string;
  title: string;
  subtitleTag: string;
  bodyParagraphs: string[];
  letterBlocks?: LetterParagraphBlock[];
  customTables?: CustomTableBlockSchema[];
  footerNote?: string;
  accentColor?: string;
  fontFamily?: MarksheetFontId;
  fontSizePx?: number;
  letterheadStyle?: 'classic-centered' | 'left-crest' | 'minimal';
  borderStyle?: 'classic-double' | 'modern-clean' | 'official-seal';
  showWatermark?: boolean;
  showPhoto?: boolean;
  showQrCode?: boolean;
  showSeal?: boolean;
  sealText?: string;
  activePresetId?: string;
  activePresetName?: string;
  updatedAt?: string;
}

export type StaffCategory = 'Teacher' | 'Staff' | 'Teaching' | 'Administration' | 'Support';

export interface Teacher {
  id: string;
  name: string;
  banglaName?: string;
  staffCategory?: StaffCategory;
  rankOrder?: number;
  employeeId?: string;
  designation: string;
  department: string;
  mpoIndexNo?: string;
  qualification?: string;
  joiningDate?: string;
  employmentType?: 'Permanent' | 'Contractual' | 'Guest';
  shift?: ShiftType;
  attendanceStartTime?: string; // Optional HH:mm override in Asia/Dhaka
  gender?: GenderType;
  dateOfBirth?: string;
  bloodGroup?: string;
  nidNumber?: string;
  email: string;
  phone: string;
  presentAddress?: string;
  permanentAddress?: string;
  emergencyContact?: string;
  password?: string;
  systemPin?: string;
  avatarUrl: string;
  avatarPublicId?: string;
  signatureUrl?: string;
  signaturePublicId?: string;
  assignedClasses: Array<{
    className: string;
    sectionName: string;
    subjectId: string;
    subjectName: string;
  }>;
  isHeadOfInstitution?: boolean;
  headRoleLabel?: string;
  headAssignedAt?: string;
  headAssignedBy?: string;
}

export interface StructuredAddress {
  division: string;
  district: string;
  upazila: string;
  customUpazila?: boolean;
  villageRoad: string;
  postOffice: string;
  postalCode: string;
}

export type StudentFieldVisibility = 'required' | 'optional' | 'hidden';
export type StudentFieldSection = 'photo' | 'academic' | 'personal' | 'parents' | 'address';

export type PromotionMode = 'merit' | 'keep-roll' | 'direct' | 'manual';

export type StudentReAdmissionStatus =
  | 'None'
  | 'Pending Re-admission'
  | 'Submitted'
  | 'Completed';

export interface StudentReAdmissionState {
  status: StudentReAdmissionStatus;
  sourceAcademicYear: string;
  sourceClassName: string;
  sourceSectionName: string;
  sourceGroup: AcademicGroup;
  sourceRollNumber: number;
  targetAcademicYear: string;
  targetClassName: string;
  targetSectionName: string;
  targetGroup: AcademicGroup;
  targetShift: ShiftType;
  targetRollNumber: number;
  examId?: string;
  examTitle?: string;
  gpa?: number;
  promotedAt: string;
  applicationId?: string;
  completedAt?: string;
}

export interface StudentPromotionRecord {
  fromClass: string;
  toClass: string;
  fromSection?: string;
  toSection?: string;
  fromGroup?: AcademicGroup;
  toGroup?: AcademicGroup;
  fromRoll?: number;
  toRoll?: number;
  academicYear?: string;
  mode: PromotionMode;
  examId?: string;
  examTitle?: string;
  gpa?: number;
  date?: string;
  promotedAt?: string;
}

export type PromotionHistoryRecord = StudentPromotionRecord;

export type StudentFieldRequirement = 'required' | 'optional' | 'hidden';

export type StudentCoreFieldKey =
  | 'avatarUrl'
  | 'className'
  | 'group'
  | 'sectionName'
  | 'shift'
  | 'rollNumber'
  | 'registrationNumber'
  | 'systemId'
  | 'password'
  | 'phone'
  | 'fullName'
  | 'banglaName'
  | 'gender'
  | 'religionGroup'
  | 'dateOfBirth'
  | 'birthRegOrNid'
  | 'bloodGroup'
  | 'fatherName'
  | 'fatherBanglaName'
  | 'fatherNid'
  | 'fatherPhone'
  | 'fatherOccupation'
  | 'fatherProfession'
  | 'motherName'
  | 'motherBanglaName'
  | 'motherNid'
  | 'motherPhone'
  | 'motherOccupation'
  | 'motherProfession'
  | 'guardianInfo'
  | 'guardianName'
  | 'guardianRelation'
  | 'guardianPhone'
  | 'presentAddress'
  | 'permanentAddress';

export interface StudentSchemaCustomField {
  id: string;
  label: string;
  type?: 'text' | 'number' | 'select';
  options?: string[];
  required?: boolean;
  requirement?: StudentFieldRequirement;
}

export interface StudentSchemaConfig {
  fields: Record<string, StudentFieldRequirement>;
  customFields?: StudentSchemaCustomField[];
}

export interface StudentFieldConfigItem {
  key: string;
  label: string;
  section: StudentFieldSection;
  visibility: StudentFieldVisibility;
  locked?: boolean;
  isCustom?: boolean;
}

export interface StudentFieldConfig {
  studentIdPrefix: string;
  fields: StudentFieldConfigItem[];
}

export interface Student {
  id: string;
  systemId: string; // e.g. BHS-2026-0001
  rollNumber: number;
  fullName: string;
  banglaName?: string;
  fatherName: string;
  fatherBanglaName?: string;
  fatherNid?: string;
  fatherPhone?: string;
  fatherOccupation?: string;
  motherName: string;
  motherBanglaName?: string;
  motherNid?: string;
  motherPhone?: string;
  motherOccupation?: string;
  hasLocalGuardian?: boolean;
  guardianName?: string;
  guardianRelation?: string;
  guardianPhone?: string;
  dateOfBirth: string;
  gender?: GenderType;
  bloodGroup?: string;
  birthRegOrNid?: string;
  className: string; // e.g. 'Class 9'
  sectionName: string; // 'A', 'B', 'Common'
  group: AcademicGroup;
  shift: ShiftType;
  religionGroup: ReligionGroup;
  batchCycle?: string;
  graduatedYear?: string;
  graduatedWing?: 'SSC' | 'HSC';
  electiveSubjectIds?: string[]; // Main group electives chosen by student (e.g. Biology, Civics)
  optionalFourthSubjectId?: string; // 4th Subject under NCTB standard
  status: 'Active' | 'Transferred' | 'Graduated' | 'Alumni';
  tcIssuedAt?: string;
  tcReason?: string;
  avatarUrl: string;
  avatarPublicId?: string;
  phone: string;
  address: string;
  presentAddress?: string;
  permanentAddress?: string;
  presentAddressDetail?: StructuredAddress;
  permanentAddressDetail?: StructuredAddress;
  sameAsPresentAddress?: boolean;
  previousInstitute?: string;
  previousGpa?: string;
  registrationNumber: string;
  password?: string;
  systemPin?: string;
  customFields?: Record<string, string>;
  promotionHistory?: StudentPromotionRecord[];
  reAdmissionState?: StudentReAdmissionState;
  updateRequest?: Partial<Student>;
  updateRequestStatus?: 'Pending' | 'Approved' | 'Rejected';
  updateRequestRejectionReason?: string;
  groupPreference?: StudentGroupPreference;
}

export interface StudentGroupPreference {
  firstChoice: AcademicGroup;
  secondChoice?: AcademicGroup;
  note?: string;
  submittedAt: string;
  targetAcademicYear?: string;
}

export interface PromotionAssignment {
  studentId: string;
  targetSection: string;
  targetGroup: AcademicGroup;
  newRoll: number;
  gpa?: number;
  totalMarks?: number;
}

export interface PromotionPayload {
  studentIds: string[];
  targetClass: string;
  targetSection: string;
  targetGroup?: AcademicGroup;
  sourceAcademicYear?: string;
  targetAcademicYear?: string;
  targetCycle?: string;
  requireReAdmission?: boolean;
  openAdmissionWindow?: boolean;
  mode: 'merit' | 'keep-roll' | 'direct';
  examId?: string;
  examTitle?: string;
  assignments: PromotionAssignment[];
}

export interface SubjectComponent {
  enabled?: boolean;
  fullMarks: number;
  passMarks: number;
  conversionPercent?: number;
}

export interface CustomSubjectComponent {
  id: string;
  label: string;
  enabled: boolean;
  fullMarks: number;
  passMarks: number;
  conversionPercent?: number;
}

export interface Subject {
  id: string;
  order?: number;
  code: string;
  name: string;
  banglaName?: string;
  classLevel: string;
  group: AcademicGroup; // Primary group tag for backward compatibility
  applicableGroups?: AcademicGroup[]; // Multi-group routing (e.g. ['Business Studies', 'Humanities'] for Gen. Science 127)
  isCompulsory: boolean;
  canBeFourthSubject: boolean;
  religionRestriction?: ReligionGroup | null;
  genderRestriction?: SubjectGenderRestriction; // e.g. 'Female' for Home Science 151/273
  combinedPaperKey?: string; // e.g. 'bangla', 'english', 'hsc-physics'
  combinedPaperTitle?: string; // e.g. 'Bangla (1st & 2nd Combined)'
  paperNumber?: 1 | 2;
  excludeFromGpa?: boolean;
  components: {
    cq: SubjectComponent;       // Theory / Creative
    mcq: SubjectComponent;      // Multiple Choice
    practical: SubjectComponent;// Lab / Practical
    ct?: SubjectComponent;      // Subject-level Class Test
  };
  customComponents?: CustomSubjectComponent[];
  totalFullMarks: number;
  totalPassMarks: number;
}

export interface Signatory {
  id: string;
  title: string;
  name: string;
  designation: string;
  signatureImgUrl?: string;
  signaturePublicId?: string;
  enabled: boolean;
}

export type ClassCycleType = 'Academic Year' | 'Academic Session';

export type ClassSectionMode = 'shared' | 'per-group';

export interface AdmissionFeeItem {
  label: string;
  amount: number;
}

export interface AcademicClass {
  id: string;
  name: string;
  order?: number;
  cycleType?: ClassCycleType;
  activeCycle?: string;
  hasSections?: boolean;
  hasGroups?: boolean;
  sectionMode?: ClassSectionMode;
  groupSections?: Partial<Record<AcademicGroup, string[]>>;
  shifts: ShiftType[];
  sections: string[];
  groups: AcademicGroup[];
  monthlyFee?: number;
  admissionFee?: number;
  openForNewAdmission?: boolean;
  openForReAdmission?: boolean;
  newAdmissionFee?: number;
  reAdmissionFee?: number;
  admissionFeeBreakdown?: AdmissionFeeItem[];
  admissionSeatLimit?: number;
  intakeYear?: string;
  screeningMethod?: 'direct' | 'written_exam' | 'lottery';
  examDate?: string;
  examTime?: string;
  examVenue?: string;
  totalMarks?: number;
  passMarks?: number;
  attendanceMode?: AttendanceMode;
  dayAttendanceOwnerMode?: DayAttendanceOwnerMode;
  lockAttendanceAfterSubmit?: boolean;
  classTeacherMappings?: SectionClassTeacherMapping[];
}

export interface AcademicSessionItem {
  year: string;
  isCurrent: boolean;
  status: 'active' | 'upcoming' | 'archived';
  description?: string;
  startDate?: string;
  endDate?: string;
}

export interface RoutinePeriodSlot {
  id: string;
  period: string;
  startTime: string;
  endTime: string;
  isBreak?: boolean;
  label?: string;
}

export interface RoutineActivity {
  id: string;
  name: string;
  defaultRoom?: string;
  requiresTeacher: boolean;
}

export interface InstituteWingsConfig {
  school: boolean;
  college: boolean;
}

export interface InstituteRules {
  enabledWings?: InstituteWingsConfig;
  activeAcademicYear: string;
  academicSessions?: AcademicSessionItem[];
  activeCollegeSession: string;
  collegeSessions?: AcademicSessionItem[];
  hscYear1Session?: string;
  hscYear2Session?: string;
  workingDays: string[];
  weekendDays: string[];
  enabledShifts: ShiftType[];
  shiftPeriodTemplates: Record<ShiftType, RoutinePeriodSlot[]>;
  routineActivities: RoutineActivity[];
  minAttendancePercent: number;
  passThresholdPercent: number;
  enableFourthSubjectBonus: boolean;
  componentWisePassRequired: boolean;
  combinePairedPapersInResult?: boolean;
  pairedPaperPassPolicy?: 'combined' | 'individual-paper';
  feeDueDayOfMonth?: number;
  lateFeeFineAmount?: number;
  promotionPolicyNote: string;
  studentFieldConfig?: StudentFieldConfig;
  studentIdPrefix?: string;
  teacherIdPrefix?: string;
  staffIdPrefix?: string;
  studentSchemaConfig?: StudentSchemaConfig;
  defaultAttendanceMode?: AttendanceMode;
  dayAttendanceOwnerMode?: DayAttendanceOwnerMode;
  lockAttendanceAfterSubmit?: boolean;
  periodToDayRollupRule?: PeriodRollupRule;
  biometricSettings?: BiometricSettings;
}

export interface GroupPeriodAssignment {
  subjectName: string;
  teacherName: string;
  room?: string;
}

export interface ParallelRoutineSession {
  id: string;
  subjectName: string;
  teacherName: string;
  room?: string;
  targetGroups: AcademicGroup[]; // ['General'] = All Groups, or e.g. ['Business Studies', 'Humanities']
  religionFilter?: ReligionGroup | null;
  onlyEnrolledStudents?: boolean;
}

export interface ClassRoutinePeriod {
  period: string;
  time: string;
  endTime?: string;
  subjectName: string;
  teacherName: string;
  room?: string;
  isBreak?: boolean;
  isGroupSplit?: boolean;
  groupSplits?: Partial<Record<AcademicGroup, GroupPeriodAssignment>>;
  parallelSessions?: ParallelRoutineSession[];
}

export interface ClassRoutineDay {
  id: string;
  className: string;
  group?: AcademicGroup | 'All';
  sectionName: string;
  shift: ShiftType;
  day: string;
  periods: ClassRoutinePeriod[];
}

export interface ExamRoutineItem {
  id: string;
  date: string;
  time: string;
  subjectId: string;
  subjectName: string;
  className: string;
  group?: AcademicGroup;
  sectionName?: string;
  room?: string;
  inspectorTeacherId: string;
  entryDeadline: string;
}

export interface ExaminerAssignment {
  id: string;
  examId: string;
  className: string;
  sectionName: string;
  group?: AcademicGroup | 'All';
  subjectId: string;
  teacherId: string;
  deadline?: string;
  assignedAt?: string;
}

export type MarksheetSectionId =
  | 'header'
  | 'bio'
  | 'table'
  | 'summary'
  | 'attendance'
  | 'custom-blocks'
  | 'signatures';

export interface MarksheetCustomField {
  id: string;
  label: string;
  scope: 'exam-wide' | 'per-student';
  placement: 'student-grid' | 'footer-notes';
  defaultValue?: string;
}

export type MarksheetFontId =
  | 'sans'
  | 'serif'
  | 'playfair'
  | 'cormorant'
  | 'lora'
  | 'crimson'
  | 'cinzel'
  | 'jakarta'
  | 'manrope'
  | 'dm-sans'
  | 'outfit';

export interface MarksheetLabelStyle {
  fontSizePx?: number;
  fontFamily?: MarksheetFontId;
  hidden?: boolean;
  bold?: boolean;
  italic?: boolean;
  align?: 'left' | 'center' | 'right';
  color?: string;
  letterSpacingPx?: number;
  bgColor?: string;
}

export interface MarksheetCustomTextBlock {
  id: string;
  title?: string;
  content: string;
  placement: 'below-header' | 'above-table' | 'below-summary' | 'above-signatures';
  align?: 'left' | 'center' | 'right';
  fontSizePx?: number;
  fontFamily?: MarksheetFontId;
  bold?: boolean;
  italic?: boolean;
  bordered?: boolean;
}

export interface MarksheetLabelsConfig {
  schoolNameOverride?: string;
  schoolMetaOverride?: string;
  examTitleOverride?: string;
  candidateNameLabel?: string;
  rollRegLabel?: string;
  rollPrefix?: string;
  regPrefix?: string;
  fatherNameLabel?: string;
  motherNameLabel?: string;
  classSectionLabel?: string;
  groupShiftLabel?: string;
  studentIdLabel?: string;
  rollLabel?: string;
  classLabel?: string;
  sectionLabel?: string;
  groupLabel?: string;
  grandTotalLabel?: string;
  dobLabel?: string;
  gradingScaleTitle?: string;
  codeColLabel?: string;
  subjectColLabel?: string;
  fullColLabel?: string;
  passColLabel?: string;
  highestColLabel?: string;
  ctColLabel?: string;
  cqColLabel?: string;
  mcqColLabel?: string;
  pracColLabel?: string;
  convertedSubtotalColLabel?: string;
  totalColLabel?: string;
  gpColLabel?: string;
  gradeColLabel?: string;
  fourthBadgeLabel?: string;
  fourthSectionLabel?: string;
  aggregateTitle?: string;
  marksUnitLabel?: string;
  scoreRatioLabel?: string;
  gpaTitle?: string;
  gradePrefixLabel?: string;
  coreGpaLabel?: string;
  fourthBonusLabel?: string;
  meritTitle?: string;
  classRankLabel?: string;
  sectionRankLabel?: string;
  passedStatusText?: string;
  failedStatusText?: string;
  workingDaysLabel?: string;
  daysPresentLabel?: string;
  conductLabel?: string;
  remarkTitle?: string;
  defaultPassRemark?: string;
  defaultFailRemark?: string;
  qrTitle?: string;
  qrSubtitle?: string;
  footerNoteText?: string;
  slColLabel?: string;
  gpaWithoutFourthLabel?: string;
  overallGpaLabel?: string;
  gpAboveTwoLabel?: string;
  additionalSubjectHeader?: string;
  guardianSignatureLabel?: string;
  classTeacherSignatureLabel?: string;
  headmasterSignatureLabel?: string;
  defaultStudentType?: string;
  serialPrefixLabel?: string;
  studentIdPrefixLabel?: string;
  scaleLetterGradeLabel?: string;
  scaleIntervalLabel?: string;
  scaleGradePointLabel?: string;
  bdNameLabel?: string;
  bdFatherLabel?: string;
  bdMotherLabel?: string;
  bdDobLabel?: string;
  bdRegLabel?: string;
  bdStudentTypeLabel?: string;
  bdClassLabel?: string;
  bdSectionLabel?: string;
  bdGroupLabel?: string;
  bdRollLabel?: string;
  bdSessionLabel?: string;
  bdMeritLabel?: string;
  bdTotalMarksLabel?: string;
  bdWorkingDaysLabel?: string;
  bdDaysPresentLabel?: string;
  bdResultStatusLabel?: string;
  bdPassedValueText?: string;
  bdFailedValueText?: string;
  bdRemarksLabel?: string;
  bdPublishDateLabel?: string;
  bdHeadSealSuffix?: string;
}

export interface BdBoardColumnWidths {
  sl?: number;
  code?: number;
  subject?: number;
  full?: number;
  pass?: number;
  ct?: number;
  cq?: number;
  mcq?: number;
  prac?: number;
  convertedSubtotal?: number;
  total?: number;
  highest?: number;
  grade?: number;
  gp?: number;
  gpaWithoutFourth?: number;
  overallGpa?: number;
}

export interface BdBoardGeometryConfig {
  innerPaddingPx?: number;
  crestHeightPx?: number;
  badgeFontSizePx?: number;
  badgePaddingX?: number;
  badgePaddingY?: number;
  gradingScaleWidthPx?: number;
  gradingScaleFontSizePx?: number;
  gradingScaleCellPadY?: number;
  bioLeftColSpan?: number;
  bioLeftLabelWidthPx?: number;
  bioRightLabelWidthPx?: number;
  bioFontSizePx?: number;
  bioRowGapPx?: number;
  tableFontSizePx?: number;
  tableCellPadY?: number;
  tableCellPadX?: number;
  summaryFontSizePx?: number;
  summaryPadY?: number;
  remarksTopGapPx?: number;
  signatureTopGapPx?: number;
  signatureLineHeightPx?: number;
  signatureLineWidthPx?: number;
  columnWidths?: BdBoardColumnWidths;
}

export type MarksheetTableColumnKey =
  | 'sl'
  | 'code'
  | 'subject'
  | 'full'
  | 'pass'
  | 'ct'
  | 'cq'
  | 'mcq'
  | 'prac'
  | 'convertedSubtotal'
  | 'components'
  | 'total'
  | 'highest'
  | 'gp'
  | 'grade';

export interface MarksTableGroupHeaderSchema {
  id: string;
  label: string;
  columnKeys: MarksheetTableColumnKey[];
  bgColor?: string;
}

export interface MarksheetTemplate {
  orientation?: 'portrait' | 'landscape';
  layoutPreset?:
    | 'simple-table'
    | 'bd-academic-transcript'
    | 'nctb-classic'
    | 'modern-editorial'
    | 'cadet-official'
    | 'compact-fit'
    | 'bd-board-transcript'
    | 'bd-school-term'
    | 'custom-builder';
  headerLayout?: 'centered' | 'left-crest' | 'split-banner';
  bioLayoutStyle?: 'grid-compact' | 'table-formal' | 'board-colon';
  density?: 'compact' | 'balanced' | 'spacious';
  pageMarginMm?: number;
  fontScale?: number;
  borderWidthPx?: number;
  borderRadiusPx?: number;
  sideBySideBioAndScale?: boolean;
  autoFitSinglePage?: boolean;
  sectionOrder?: MarksheetSectionId[];
  borderStyle?:
    | 'classic-double'
    | 'modern-clean'
    | 'official-seal'
    | 'ornate-guilloche'
    | 'diploma-crest'
    | 'corner-brackets'
    | 'none';
  accentColor?: string;
  fontFamily?: 'sans' | 'serif';
  headingFont?: MarksheetFontId;
  bodyFont?: MarksheetFontId;
  pageBackgroundUrl?: string;
  pageBackgroundPublicId?: string;
  pageBackgroundOpacity?: number;
  watermarkLogoUrl?: string;
  watermarkLogoPublicId?: string;
  watermarkScalePercent?: number;
  watermarkOpacity?: number;
  watermarkBlendMode?: 'behind' | 'multiply-overlay';
  boardTitle?: string;
  headerSubtitle?: string;
  boardUpazila?: string;
  boardDistrict?: string;
  boardSchoolCode?: string;
  serialPrefix?: string;
  publicationDate?: string;
  defaultWorkingDays?: number;
  showHeader?: boolean;
  showStudentPhoto?: boolean;
  showBanglaName?: boolean;
  showFatherMother?: boolean;
  showRollReg?: boolean;
  showClassSectionGroup?: boolean;
  showSystemId?: boolean;
  showDateOfBirth?: boolean;
  showGradingScale?: boolean;
  showSlCol?: boolean;
  showSubjectCode?: boolean;
  showFullMarksCol?: boolean;
  showPassMarksCol?: boolean;
  showHighestMarksCol?: boolean;
  showCombinedPaperDetails?: boolean;
  combinedPaperDisplayMode?: 'merged-total-gp' | 'individual-rows';
  showGradePointCol?: boolean;
  separateFourthSubjectRow?: boolean;
  tableColumnOrder?: MarksheetTableColumnKey[];
  columnWidths?: Partial<Record<MarksheetTableColumnKey, number>>;
  marksHeaderGroups?: MarksTableGroupHeaderSchema[];
  useCustomBioMatrix?: boolean;
  bioMatrixRows?: BioTableRowSchema[];
  customTableBlocks?: CustomTableBlockSchema[];
  showCoreGpaAndBonus?: boolean;
  showMeritRank?: boolean;
  showAttendanceConduct?: boolean;
  showWorkingDaysBox?: boolean;
  showDaysPresentBox?: boolean;
  showQrVerification?: boolean;
  crestHeightPx?: number;
  qrSizePx?: number;
  gradingScaleWidthPx?: number;
  signatureLineHeightPx?: number;
  signatureLineWidthPx?: number;
  watermarkLocked?: boolean;
  labels?: Partial<MarksheetLabelsConfig>;
  labelStyles?: Record<string, MarksheetLabelStyle>;
  customTextBlocks?: MarksheetCustomTextBlock[];
  customFields?: MarksheetCustomField[];
  bdBoardGeometry?: BdBoardGeometryConfig;
  bdSectionOrder?: Array<'header' | 'bio' | 'table' | 'summary' | 'remarks' | 'signatures'>;
  activeCustomPresetId?: string;
  activeCustomPresetName?: string;
}

export interface StudentMarksheetMeta {
  workingDays?: number;
  daysPresent?: number;
  conduct?: string;
  promotionStatus?: string;
  teacherRemark?: string;
  studentType?: string;
  meritPositionOverride?: string;
  customValues?: Record<string, string>;
  autoFillAttendance?: boolean;
  attendanceFromDate?: string;
  attendanceToDate?: string;
}

export interface SavedTabulationRecord {
  savedAt: string;
  savedBy?: string;
  academicYear?: string;
  term?: string;
  records: ExamResultRecord[];
  summary: {
    totalCandidates: number;
    passedCount: number;
    failedCount: number;
    aPlusCount: number;
  };
}

export interface Exam {
  id: string;
  title: string;
  academicYear: string;
  term: string;
  targetClasses?: string[]; // Classes eligible for this examination
  gradingMode?: 'gpa' | 'marks-only';
  classGradingModes?: Record<string, 'gpa' | 'marks-only'>;
  classShowConvertedSubtotal?: Record<string, boolean>; // Per-class manual toggle for marksheet print
  enableCT?: boolean; // When false/omitted: CT column is completely hidden
  ctMaxMarks?: number; // e.g. 20
  writtenRatioPercent?: number; // e.g. 80
  excludedSubjectIds?: string[]; // Specific subject IDs excluded from this exam (e.g. Agri/ICT circular)
  marksheetBgUrl?: string;
  marksheetBgPublicId?: string;
  stationeryMode: 'full-design' | 'pre-printed-overlay';
  signatories: Signatory[];
  marksheetTemplate?: MarksheetTemplate;
  studentMarksheetMeta?: Record<string, StudentMarksheetMeta>;
  status: 'Draft' | 'MarksEntry' | 'Locked' | 'Published';
  publishedAt?: string;
  scheduledPublishAt?: string;
  examRoutine?: ExamRoutineItem[];
  examinerAssignments?: ExaminerAssignment[];
  savedTabulation?: SavedTabulationRecord;
}

export interface MarkEntry {
  id: string;
  examId: string;
  studentId: string;
  subjectId: string;
  isAbsent?: boolean; // When true: Student was absent (red AB, GP 0, Grade F)
  ctMarks?: number; // Optional Class Test Marks
  cqMarks: number;
  mcqMarks: number;
  practicalMarks: number;
  customMarks?: Record<string, number>; // Raw entered marks keyed by CustomSubjectComponent.id
  totalMarks: number;
  gradePoint: number;
  letterGrade: string;
  isPassed: boolean;
  isOptionalFourth: boolean;
  isLocked: boolean;
  isSentToTabulation?: boolean;
  sentToTabulationAt?: string;
}

export interface ResultCustomComponentBreakdown {
  id: string;
  label: string;
  rawMarks: number;
  convertedMarks: number;
  fullMarks: number;
  passMarks: number;
  rawFullMarks: number;
  conversionPercent: number;
}

export interface ResultSubjectBreakdown {
  order?: number;
  subjectCode: string;
  subjectName: string;
  isAbsent?: boolean;
  ct?: number;
  ctRaw?: number;
  ctEnabled?: boolean;
  ctFull?: number;
  ctPass?: number;
  cq: number;
  cqPass: number;
  cqFull?: number;
  cqEnabled?: boolean;
  mcq: number;
  mcqPass: number;
  mcqFull?: number;
  mcqEnabled?: boolean;
  practical: number;
  practicalPass: number;
  practicalFull?: number;
  practicalEnabled?: boolean;
  writtenConvertedSubtotal?: number;
  writtenConversionActive?: boolean;
  writtenConversionLabel?: string;
  customComponents?: ResultCustomComponentBreakdown[];
  total: number;
  fullMarks: number;
  passMarks?: number;
  gradePoint: number;
  letterGrade: string;
  isPassed: boolean;
  isFourthSubject: boolean;
  combinedPapers?: Array<{
    subjectCode: string;
    subjectName: string;
    isAbsent?: boolean;
    ct?: number;
    ctEnabled?: boolean;
    cq: number;
    cqEnabled?: boolean;
    cqFull?: number;
    mcq: number;
    mcqEnabled?: boolean;
    mcqFull?: number;
    practical: number;
    practicalEnabled?: boolean;
    practicalFull?: number;
    writtenConvertedSubtotal?: number;
    writtenConversionActive?: boolean;
    writtenConversionLabel?: string;
    customComponents?: ResultCustomComponentBreakdown[];
    total: number;
    fullMarks: number;
    passMarks?: number;
  }>;
}

export interface ExamResultRecord {
  id: string;
  examId: string;
  examTitle: string;
  academicYear: string;
  studentId: string;
  systemId: string;
  rollNumber: number;
  studentName: string;
  fatherName: string;
  motherName: string;
  className: string;
  sectionName: string;
  group: AcademicGroup;
  shift: ShiftType;
  registrationNumber: string;
  subjects: ResultSubjectBreakdown[];
  totalMarksObtained: number;
  totalFullMarks: number;
  gpaWithoutFourth: number;
  fourthSubjectBonus: number;
  finalGPA: number;
  finalLetterGrade: string;
  percentage?: number;
  gradingMode?: 'gpa' | 'marks-only';
  isPassed: boolean;
  failedSubjectCodes: string[];
  classRank?: number; // Overall rank across the entire grade level (all sections)
  sectionRank?: number; // Rank within this student's section
  attendancePresent?: number;
  attendanceTotalDays?: number;
  conductGrade?: string; // e.g. 'Outstanding', 'Good'
  teacherRemarks?: string;
  publishedAt: string;
}

export interface Notice {
  id: string;
  title: string;
  category: 'all' | 'academic' | 'admissions' | 'examinations';
  publishDate: string;
  badge: 'New' | 'Exam' | 'Results' | 'Notice';
  description: string;
  fileName?: string;
  attachmentUrl?: string;
  attachmentPublicId?: string;
}

export interface AdmissionPaymentSummary {
  feeAmount: number;
  paidAmount: number;
  feeBreakdown?: AdmissionFeeItem[];
  paymentChannel: 'Cash' | 'bKash' | 'Nagad' | 'Rocket' | 'Online MFS' | 'Waived';
  trxId?: string;
  senderPhone?: string;
  paymentStatus: 'Not Required' | 'Pending Verification' | 'Paid';
  invoiceId?: string;
  receiptNo?: string;
  paidAt?: string;
  verifiedBy?: string;
  smsNotifiedAt?: string;
}

export interface AdmissionApplication {
  id: string;
  applicantName: string;
  applicantInitials: string;
  applicationCode: string;
  applicationType?: 'new' | 're-admission';
  targetAcademicYear?: string;
  linkedStudentId?: string;
  linkedSystemId?: string;
  previousYear?: string;
  previousClass?: string;
  previousSection?: string;
  previousRoll?: number;
  grade: string;
  appliedTime: string;
  score: string;
  status: 'Approved' | 'Under Review' | 'Pending' | 'Admitted';
  gender?: GenderType;
  banglaName?: string;
  dateOfBirth?: string;
  bloodGroup?: string;
  birthRegOrNid?: string;
  shift?: ShiftType;
  sectionName?: string;
  avatarUrl?: string;
  avatarPublicId?: string;
  fatherName?: string;
  fatherBanglaName?: string;
  fatherNid?: string;
  fatherPhone?: string;
  fatherOccupation?: string;
  motherName?: string;
  motherBanglaName?: string;
  motherNid?: string;
  motherPhone?: string;
  motherOccupation?: string;
  hasLocalGuardian?: boolean;
  guardianName?: string;
  guardianRelation?: string;
  guardianPhone?: string;
  phone?: string;
  presentAddress?: string;
  permanentAddress?: string;
  presentAddressDetail?: StructuredAddress;
  permanentAddressDetail?: StructuredAddress;
  sameAsPresentAddress?: boolean;
  previousInstitute?: string;
  previousGpa?: string;
  religionGroup?: ReligionGroup;
  group?: AcademicGroup;
  electiveSubjectIds?: string[];
  optionalFourthSubjectId?: string;
  assignedClass?: string;
  assignedSection?: string;
  assignedRoll?: number;
  customFields?: Record<string, string>;
  customAnswers?: Record<string, string>;
  paymentSummary?: AdmissionPaymentSummary;

  // Screening & Written Exam
  testRollNumber?: string;
  admitCardIssued?: boolean;
  admitCardIssuedAt?: string;
  examVenue?: string;
  examRoom?: string;
  seatNumber?: string;
  writtenScore?: number;
  vivaScore?: number;
  totalScore?: number;
  meritRank?: number;
  waitingRank?: number;
  selectionStatus?: 'applied' | 'admit_issued' | 'selected' | 'waiting' | 'rejected' | 'admitted';
  meritPublished?: boolean;
  qrToken?: string;
}

export interface AdmissionIntakeAnnouncement {
  id: string;
  targetAcademicYear: string;
  title: string;
  noticeText?: string;
  status: 'Announced' | 'Open' | 'Closed';
  openNewClasses: string[];
  openReAdmissionOnPromotion: boolean;
  autoOpenOnPromotion: boolean;
  applicationDeadline?: string;
  announcedAt: string;
  openedAt?: string;
  triggeredByPromotionAt?: string;
  triggeredByPromotionClass?: string;
  closedAt?: string;
}

export type SignatoryDesignationPreset =
  | 'Principal'
  | 'Headmaster'
  | 'Acting Headmaster'
  | 'Vice Principal'
  | 'Admission Coordinator'
  | 'Convener, Admission Committee'
  | 'Controller of Examinations'
  | 'Custom';

export interface AdmissionDocumentSignatory {
  designationPreset: SignatoryDesignationPreset;
  customDesignation?: string;
  personName?: string;
  showSchoolSeal?: boolean;
  signatureImageUrl?: string;
}

export interface AdmissionSignatoriesConfig {
  applicationForm: AdmissionDocumentSignatory;
  admitCard: AdmissionDocumentSignatory;
  paymentReceipt: AdmissionDocumentSignatory;
}

export interface AdmissionPostSubmitConfig {
  headline: string;
  cashCounterSteps: string;
  mfsVerificationSteps: string;
  admitDownloadNote: string;
  helplineText?: string;
}

export interface AdmitCardTemplateConfig {
  paperLayout: 'single-a4' | 'two-up-a4';
  title: string;
  subtitle?: string;
  borderStyle: 'double' | 'classic' | 'minimal';
  accentColor: 'slate' | 'maroon' | 'navy' | 'emerald';
  showCrest: boolean;
  showWatermark: boolean;
  watermarkOpacity: number;
  showPhoto: boolean;
  showBanglaName: boolean;
  showParents: boolean;
  showDob: boolean;
  showPhone: boolean;
  showShiftGroup: boolean;
  showRoomSeat: boolean;
  showQrVerification: boolean;
  instructions: string[];
}

export interface AdmissionFormConfig {
  heading: string;
  instructions: string;
  signatoryName: string;
  signatoryTitle: string;
  intakeAnnouncement?: AdmissionIntakeAnnouncement;
  admissionSchemaConfig?: StudentSchemaConfig;
  postSubmitInstructions?: AdmissionPostSubmitConfig;
  admitCardTemplate?: AdmitCardTemplateConfig;
  signatories?: AdmissionSignatoriesConfig;
  customFields: Array<{
    id: string;
    label: string;
    required: boolean;
  }>;
}

export type AcademicEventCategory =
  | 'Class Days'
  | 'Holiday'
  | 'Exam'
  | 'Important Event'
  | 'Admission';

export interface AcademicEvent {
  id: string;
  title: string;
  day: string;
  month: string;
  type: 'Exam' | 'Public Live' | 'Internal' | 'Holiday' | 'Class Days' | 'Event';
  location: string;
  time: string;
  startDate?: string;
  endDate?: string;
  academicYear?: string;
  targetWing?: 'All' | 'School (Class 1–10)' | 'College (Class 11–12)';
  category?: AcademicEventCategory;
  description?: string;
  visibility?: 'Public & Portals' | 'Portals Only' | 'Admin Only';
}

export interface StudentInvoice {
  id: string;
  invoiceNo: string;
  studentId: string;
  studentName: string;
  rollNumber: number;
  className: string;
  sectionName: string;
  month: string;
  academicYear: string;
  feeCategory?: 'Tuition' | 'Admission' | 'Re-admission' | 'Other';
  applicationId?: string;
  feeBreakdown?: AdmissionFeeItem[];
  grossPayable?: number;
  waiverTotal?: number;
  totalPayable: number;
  paidAmount: number;
  status: 'Paid' | 'Partial' | 'Unpaid' | 'Pending Verification' | 'Waived';
  issuedDate?: string; // YYYY-MM-DD
  dueDate?: string; // YYYY-MM-DD
  submittedAmount?: number;
  submittedAt?: string;
  verifiedBy?: string;
  verifiedAt?: string;
  paymentMethod?: 'Cash' | 'bKash' | 'Nagad' | 'Rocket' | 'Bank';
  transactionId?: string;
  paymentDate?: string;
  smsNotifiedAt?: string;
  invoiceDedupKey?: string;
}

export type PaymentChannelId =
  | 'bKash'
  | 'Nagad'
  | 'Rocket'
  | 'JanataPay'
  | 'SSLCommerz'
  | 'Bank'
  | 'Cash';

export interface MfsGatewayConfig {
  defaultMonthlyFee: number;
  onlineCheckoutMode?: 'manual-trx' | 'gateway-api';
  bkash: { enabled: boolean; merchantNumber: string; appKey: string; mode: 'Sandbox' | 'Live' };
  nagad: { enabled: boolean; merchantNumber: string; merchantId: string; mode: 'Sandbox' | 'Live' };
  rocket: { enabled: boolean; merchantNumber: string; billerId: string; mode: 'Sandbox' | 'Live' };
  janataPay?: {
    enabled: boolean;
    merchantId: string;
    accountNumber: string;
    mode: 'Sandbox' | 'Live';
  };
  sslcommerz?: {
    enabled: boolean;
    storeLabel: string;
    mode: 'Sandbox' | 'Live';
  };
  bankSlip?: {
    enabled: boolean;
    bankName: string;
    accountName: string;
    accountNumber: string;
    branch: string;
    routingNumber?: string;
  };
  cashCounter?: {
    enabled: boolean;
    instructions?: string;
  };
}

export type BiometricVendor = 'zkteco' | 'hikvision' | 'generic';
export type BiometricDeviceScope = 'staff' | 'students' | 'mixed';
export type BiometricPunchDirection = 'in' | 'out' | 'unknown';
export type BiometricPunchSource = 'push' | 'csv' | 'simulator';

export interface BiometricSettings {
  enabled: boolean;
  gracePeriodMinutes: number;
  absentCutoffTime: string; // HH:mm in Asia/Dhaka
  morningStartTime?: string; // Default HH:mm for Morning shift
  dayStartTime?: string; // Default HH:mm for Day shift
  staffStartTime?: string; // Default HH:mm for Teachers & Staff
  minCheckoutGapMinutes?: number; // Minimum gap between check-in and check-out
  respectManualOverrides: boolean;
  respectApprovedLeaves: boolean;
  autoSyncToAttendanceSheet: boolean;
}

export type StaffAttendanceSource = 'biometric' | 'manual' | 'leave';

export interface StaffAttendanceDeviceTrailItem {
  deviceId: string;
  deviceName: string;
  time: string; // HH:mm:ss in Asia/Dhaka
}

export interface StaffAttendanceRecord {
  id: string;
  date: string; // YYYY-MM-DD in Asia/Dhaka
  teacherId: string;
  name: string;
  employeeId?: string;
  designation?: string;
  staffCategory: 'Teacher' | 'Staff';
  shift: ShiftType;
  status: AttendanceStatus;
  checkIn?: string; // HH:mm:ss
  checkOut?: string; // HH:mm:ss
  expectedStartTime: string; // HH:mm
  lateMinutes: number;
  workedMinutes: number;
  punchCount: number;
  deviceTrail: StaffAttendanceDeviceTrailItem[];
  source: StaffAttendanceSource;
  overrideReason?: string;
  updatedBy?: string;
  updatedAt: string;
}

export interface BiometricDevice {
  id: string;
  name: string;
  vendor: BiometricVendor;
  serialNumber: string;
  scope: BiometricDeviceScope;
  shift: ShiftType;
  shiftStartTime: string; // HH:mm in Asia/Dhaka
  location?: string;
  enabled: boolean;
  tokenPrefix: string;
  lastSeenAt?: string;
  lastPunchCount?: number;
  createdAt: string;
  updatedAt: string;
}

export interface BiometricMapping {
  id: string;
  deviceId: string; // BiometricDevice.id or 'ALL'
  deviceUserId: string;
  targetType: 'student' | 'teacher';
  targetId: string;
  targetName: string;
  codeOrRoll?: string;
  createdAt: string;
  updatedAt: string;
}

export interface BiometricPunchEvent {
  id: string;
  dedupKey: string;
  deviceId: string;
  deviceSerial: string;
  vendor: BiometricVendor;
  deviceUserId: string;
  punchedAt: string; // ISO string
  date: string; // YYYY-MM-DD in Asia/Dhaka
  time: string; // HH:mm:ss in Asia/Dhaka
  direction: BiometricPunchDirection;
  verifyMode?: string;
  source: BiometricPunchSource;
  mappedTargetType?: 'student' | 'teacher';
  mappedTargetId?: string;
  mappedTargetName?: string;
  status: 'applied' | 'unmapped' | 'ignored' | 'duplicate';
  classifiedStatus?: 'P' | 'L';
  note?: string;
  createdAt: string;
}

export interface SmsGatewayConfig {
  provider: 'BulkSMSBD' | 'SSLWireless' | 'Twilio' | 'CustomHTTP';
  senderId: string;
  endpointUrl: string;
  apiKeyConfigured: boolean;
  autoResultSms: boolean;
  autoFeeReceiptSms: boolean;
}

export interface SmsLog {
  id: string;
  recipientGroup: string;
  recipientCount: number;
  message: string;
  sentAt: string;
  status: 'Delivered' | 'Queued' | 'Not Configured' | 'Partial' | 'Failed';
  provider?: string;
  deliveredCount?: number;
  failedCount?: number;
  errorSummary?: string;
}

export interface AdminUserAccount {
  id: string;
  username: string;
  fullName: string;
  password: string;
  role: 'Admin' | 'Institute Manager' | 'Accountant' | 'Exam Controller';
  active: boolean;
  permissions?: import('./rbac').AdminTabId[];
  hasStoredPassword?: boolean;
}

export type AttendanceStatus = 'P' | 'A' | 'L' | 'LV';

export type AttendanceMode = 'day' | 'period';

export type DayAttendanceOwnerMode = 'class_teacher' | 'first_period';

export type PeriodRollupRule = 'first_period' | 'majority' | 'any_present';

export interface SectionClassTeacherMapping {
  shift: ShiftType;
  group: AcademicGroup | string;
  sectionName: string;
  teacherId: string;
  teacherName?: string;
}

export interface AttendanceEntry {
  studentId: string;
  rollNumber: string;
  fullName: string;
  status: AttendanceStatus;
  remark?: string;
  leaveRequestId?: string;
}

export interface AttendanceRecord {
  id: string;
  date: string; // YYYY-MM-DD
  className: string;
  group: string;
  sectionName: string;
  shift: ShiftType;
  periodKey?: string; // 'DAY' for day-wise, period ID/label for period-wise
  periodNumber?: number;
  periodLabel?: string;
  subjectName?: string;
  attendanceMode?: AttendanceMode;
  ownerTeacherId?: string;
  ownerTeacherName?: string;
  takenById: string;
  takenByName: string;
  takenByRole: string;
  submittedAt?: string;
  lockedAt?: string;
  updatedAt: string;
  isProxySubmission?: boolean;
  isHolidayOverride?: boolean;
  smsNotifiedAt?: string;
  smsStatus?: SmsLog['status'];
  smsNotifiedStudentIds?: string[];
  summary: {
    present: number;
    absent: number;
    late: number;
    leave: number;
    total: number;
  };
  entries: AttendanceEntry[];
}

export type LeaveRequestStatus = 'pending' | 'approved' | 'rejected' | 'cancelled';

export interface LeaveRequest {
  id: string;
  studentId: string;
  studentName: string;
  rollNumber?: string;
  className: string;
  group: string;
  sectionName: string;
  shift: ShiftType;
  startDate: string; // YYYY-MM-DD
  endDate: string; // YYYY-MM-DD
  totalWorkingDays: number;
  reason: string;
  attachmentNote?: string;
  status: LeaveRequestStatus;
  reviewedBy?: string;
  reviewedById?: string;
  reviewedRole?: string;
  reviewRemark?: string;
  reviewedAt?: string;
  createdAt: string;
  updatedAt: string;
}

export interface AttendanceProxyAssignment {
  id: string;
  kind: 'proxy';
  date: string;
  className: string;
  group: string;
  sectionName: string;
  shift: ShiftType;
  periodKey: string; // 'DAY' or period key
  proxyTeacherId: string;
  proxyTeacherName: string;
  assignedById: string;
  assignedByName: string;
  reason?: string;
  createdAt: string;
}

export interface LateArrivalFlag {
  id: string;
  kind: 'late_flag';
  date: string;
  className: string;
  group: string;
  sectionName: string;
  shift: ShiftType;
  studentId: string;
  studentName: string;
  rollNumber?: string;
  flaggedByTeacherId: string;
  flaggedByTeacherName: string;
  periodLabel?: string;
  note?: string;
  status: 'pending' | 'accepted' | 'dismissed';
  resolvedByName?: string;
  resolvedAt?: string;
  createdAt: string;
}

export type FeeHeadFrequency = 'monthly' | 'annual' | 'one_time' | 'exam';

export interface FeeHead {
  id: string;
  code: string; // e.g. 'TUITION', 'SESSION', 'EXAM', 'LAB'
  name: string;
  banglaName?: string;
  frequency: FeeHeadFrequency;
  defaultAmount: number;
  isActive: boolean;
  order: number;
  description?: string;
  createdAt: string;
  updatedAt: string;
}

export interface ClassFeeStructureItem {
  feeHeadId: string;
  feeHeadCode?: string;
  feeHeadName: string;
  amount: number;
  frequency: FeeHeadFrequency;
}

export interface ClassFeeStructure {
  id: string;
  className: string;
  academicYear: string;
  items: ClassFeeStructureItem[];
  dueDayOfMonth?: number; // 1–28, defaults to 10
  lateFeeAmount?: number;
  updatedAt: string;
  updatedBy?: string;
}

export type PaymentTransactionKind = 'payment' | 'waiver' | 'reversal';

export type PaymentLedgerMethod =
  | 'Cash'
  | 'bKash'
  | 'Nagad'
  | 'Rocket'
  | 'Bank'
  | 'Waiver'
  | 'Reversal';

export interface PaymentKhatAllocation {
  feeHeadId?: string;
  label: string;
  amount: number;
}

/**
 * Append-only immutable financial ledger record stored in `payment_transactions`.
 * Reversals never mutate or delete prior entries; instead a new `kind: 'reversal'`
 * entry referencing `reversesTxId` is appended.
 */
export interface PaymentTransaction {
  id: string;
  receiptNo: string;
  invoiceId: string;
  invoiceNo: string;
  studentId: string;
  studentName: string;
  rollNumber: number;
  className: string;
  sectionName: string;
  academicYear: string;
  month: string;
  kind: PaymentTransactionKind;
  amount: number; // Always positive BDT; sign/effect determined by `kind` & `reversesKind`
  reversesTxId?: string;
  reversesKind?: 'payment' | 'waiver';
  method: PaymentLedgerMethod;
  transactionId?: string;
  khatAllocations: PaymentKhatAllocation[];
  reason?: string;
  recordedDate: string; // YYYY-MM-DD (Asia/Dhaka)
  recordedBy: string;
  recordedByRole: string;
  createdAt: string; // ISO timestamp
}