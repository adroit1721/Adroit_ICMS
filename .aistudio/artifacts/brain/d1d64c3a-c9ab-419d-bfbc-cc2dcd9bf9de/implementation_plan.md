# Examination Suite Overhaul, Query-First Workflow, Report Analytics & Mail-Merge Studio

This revised plan combines every architectural module we discussed—the **Query-First** Examination UX overhaul, safe **Publish / Unpublish** controls, unified **Routine & Examiner Assignment**, **`With GPA` / `Without GPA`** compilation, configurable **Paired Paper (1st & 2nd Paper)** rules, the **6-variant Expanded Report Suite**, **Excel Subject-Wise Bulk Mark Entry**, and the **Mail-Merge Marksheet & Document Studio** with structured dataset binding and layout presets.

---

### User Review & Critical Decisions

> [!IMPORTANT]
> Confirm these defaults before we start building (or reply with any tweaks):

* **Paired Paper Pass Rule (`Combined` vs. `Individual Paper`)**: Institute Settings will include a toggle choosing whether paired subjects like Bangla (101 + 102) and English (107 + 108) evaluate Pass/Fail based on **Combined Total (out of 200)** or require **Passing Each Paper Individually**—while Tabulation always shows 1st Paper marks, 2nd Paper marks, Combined Total, and Combined Grade/GPA side-by-side.
* **`With GPA` vs. `Without GPA` Scope**: Each Exam stores a default grading mode (`Standard 5.00 GPA` vs. `Marks-Only / Without GPA`), plus per-class overrides (e.g., Nursery–Class 5 defaulting to Marks-Only) and a live toggle on Tabulation, Reports, and Marksheets.
* **Marksheet Studio Presets & Custom Layouts**: Includes three ready-to-use formal presets (**NCTB Classic Board Layout**, **Modern Minimalist**, and **Official Cadet College Style**) plus pre-printed stationery overlay and Mail-Merge block editing. *If you want to upload an exact demo screenshot later, we can add it as a 4th exact preset.*

---

## 1. Overview & Core Concept

* **What It Does**: Transforms the Examination, Teacher Duty, and Document Printing modules into a clean **Query-First** system where heavy rosters and matrices only load after selecting `Academic Year → Class → Group/Section`, while adding reversible exam publishing, a complete institutional analytics report suite, configurable NCTB paired-paper & non-GPA grading rules, Excel template mark upload/validation, and a shared Mail-Merge Document & Marksheet Studio.
* **Target Audience / Persona**: Examination Controllers, Academic Administrators, School Clerks, and Subject Teachers (both desktop and mobile).
* **Key Value**: Removes clutter and slow loads on 100–200+ student batches, eliminates duplicate Examiner configuration, automates offline Excel mark entry, catches failure trends and board registration clearances early, and turns every institutional document and marksheet into a live mail-merge template backed by verified Tabulation and Student Directory data.

---

## 2. User Experience & Visual Design

### Key User Flows

1. **Step 1 — Exam Setup, Rules & Safe Publish / Unpublish**:
   * Configure Exam title, Academic Year, default **Grading Mode (`With GPA` vs. `Without GPA`)**, optional Class Test (CT) rules, and per-class subject inclusion checklist.
   * **Institute Rule Setting for Paired Papers**: Toggle between **Combined Aggregate Pass** (e.g., 33% on 200 total across 1st + 2nd paper) and **Individual Paper Pass** (must pass 1st and 2nd paper independently).
   * **Reversible Publishing & Admin Preview**: Exams stay `Draft` until ready; admins can open an internal **Preview Public Result** view to verify student lookup & transcripts before publishing, click **Publish Results Live Now** to push the Official Tabulation Snapshot live, or click **Unpublish to Draft** anytime to take a test or corrected exam offline without affecting other published exams.

2. **Step 2 — Unified Routine & Paper Inspector Assignment (Admin & Teacher Portal)**:
   * **Eliminates Duplicate Panel**: Removes the separate redundant Examiner panel under Elective Registration and unifies **Exam Routine + Paper Inspector / Examiner Assignment** into one workspace.
   * **Admin Query-First Matrix**: Opens with blank filters (`Academic Year → Exam → Class → Group/Section`) and a subtle completion counter per class (e.g., `Class 6 · 8/8 scheduled`). Querying `Class 6` loads a single inline grid for Class 6's included subjects (`Subject | Date | Time | Room | Assigned Examiner | Entry Deadline | Save`); switching to `Class 7` clears Class 6 cleanly so nothing stacks vertically.
   * **Teacher Portal Routine View**: Defaults to a focused **"My Assigned Exam Duties"** view and requires choosing `Exam + Class + Section` before showing broader schedule rows.

3. **Step 3 — Query-First Bulk Elective & 4th Subject Registration**:
   * Opens to an empty prompt until `Academic Year → Class → Group → Section` is queried.
   * Loads only that queried batch with roll/name search and bulk checkboxes to assign compulsory electives and optional 4th subjects.

4. **Step 4 — Query-First Mark Entry & Excel Subject-Wise Bulk Upload**:
   * `Class`, `Section`, and `Subject` start unselected so no default roster paints on mount.
   * Selecting `Academic Year → Exam → Class → Group/Section → Subject` reveals:
     * **Direct Roster Table**: Keyboard-navigable mark inputs (`CT`, `CQ`, `MCQ`, `Practical`, Custom heads), `AB` (Absent) toggle, Save Draft, and Send & Lock to Tabulation.
     * **Excel Subject-Wise Bulk Workflow**:
       1. Click **Download Excel Template (`.xlsx` / `.csv`)** → downloads a file pre-filled with that cohort's `System ID`, `Roll Number`, `Student Name`, and columns strictly matching that subject's enabled heads.
       2. Enter marks offline in Excel or Google Sheets.
       3. Click **Upload Completed Excel** → parses rows, checks Student ID / Roll validity, catches out-of-range marks (e.g., `105` for `100` max) or non-numeric entries, and renders a **Validation & Diff Preview** table before committing to the database in one click.

5. **Step 5 — Query-First Tabulation (`With GPA` / `Without GPA`, Paired Papers & Report Suite)**:
   * Remains empty until `Academic Year → Class → Group/Section` and Compilation Mode (`Single Exam`, `Joined Subject Average`, `Joined Term Average`) are queried.
   * **Paired Paper Columns**: Subjects like Bangla (101 + 102) and English (107 + 108) render a clean two-tier table header showing `1st Paper Obtained` + `2nd Paper Obtained` alongside their `Combined Total (out of 200)`, `Average %`, and single `Grade / GP`.
   * **With GPA vs. Without GPA Mode**: Switching to `Without GPA` removes all GP, GPA, and Letter Grade columns across Tabulation, Reports, and Marksheets, grading purely on subject pass thresholds, `Total Marks`, `Percentage (%)`, and `Merit Rank`.
   * **Expanded 6-Report Analytics Suite** *(for the queried cohort, print-ready in A4 / A3 / Legal)*:
     1. **Full Tabulation Register (TR Sheet) & Merit Rank List** *(1st, 2nd, 3rd... ranked by GPA+Total or Marks-Only)*
     2. **Subject-Wise GPA & Grade Distribution Matrix (Bell Curve Report)** *(counts of `A+`, `A`, `A-`, `B`, `C`, `D`, `F` per subject in the class to audit paper difficulty and teaching outcomes)*
     3. **Pass/Fail & Remedial Failure Analysis Report** *(lists students failing 1, 2, or 3+ subjects grouped by subject code for remedial coaching)*
     4. **CT vs. Terminal (CQ / MCQ / Practical) Component Breakdown** *(granular average & pass analysis separating continuous assessment from written/practical exam performance)*
     5. **Cumulative / Multi-Term Longitudinal Progress Report** *(combines 1st Terminal, Mid-Term, and Annual exams into a multi-column yearly trend sheet with attendance)*
     6. **Board Registration & Testimonial Clearance + Absentee/Missing Mark Tracker** *(verifies SSC/HSC clearance & passing eligibility alongside missing examiner mark audits)*

6. **Step 6 — Mail-Merge Marksheet Studio & Institutional Document Studio**:
   * **Structured Marksheet Dataset & Layout Presets**:
     * Every marksheet binds directly to a complete structured data context: **Institution Meta** (`School Name`, `EIIN`, `Board Code`, `Address`, `Crest`, `Principal Signatory`), **Student Bio** (`Full Name`, `Bangla Name`, `System ID`, `Roll`, `Registration No`, `Class`, `Section`, `Group`, `Shift`, `DOB`, `Father's & Mother's Name`, `Photo`), and **Academic Performance** (`Code`, `Name`, `CT/CQ/MCQ/Practical`, `Total`, `GP`, `Letter Grade`, `Total Obtained`, `Full Marks`, `GPA` or `Marks-Only %`, `Class Rank`, `Section Rank`, `Attendance Days Present/Working`, `Conduct Grade`, `Teacher Remarks`, `Verification QR Code`).
     * Instant switching between **NCTB Classic Board Layout**, **Modern Minimalist**, and **Official Cadet College Style** presets, plus Pre-Printed Overlay calibration and **Batch A4 PDF / Print** per queried section.
   * **Shared Mail-Merge Template Engine**:
     * Both **Document Studio** (Testimonials, Transfer Certificates, Character Certificates, Admit Cards, Registration Cards, Seat Plans, Attendance Sheets, Custom Merit Awards) and **Marksheet Studio** share a clickable **Token / Field Inserter** (`{{studentName}}`, `{{banglaName}}`, `{{fatherName}}`, `{{rollNumber}}`, `{{className}}`, `{{gpa}}`, `{{finalGrade}}`, `{{totalMarks}}`, `{{percentage}}`, `{{classRank}}`, `{{subjectTable}}`, `{{qrCode}}`, plus `#` alias shortcuts).
     * Admins customize layout blocks once and render/batch-print dynamically for any single student or queried class/section.

### Visual Identity & Theme

* **Aesthetic Direction**: Authoritative institutional academic ledger — crisp off-white background (`--background`), clean white elevated work planes (`--surface-container-lowest`), subtle `1px` borders, burgundy primary CTAs (`--primary-container`), and high-contrast slate-indigo ink (`--on-surface`).
* **Typography & Tabular Discipline**: `Plus Jakarta Sans` headings paired with crisp UI sans labels and strict `tabular-nums` / monospace figures on every mark cell, roll number, percentage, GPA, date, and rank column.
* **Component & Spatial Restraint**: Single-elevation flat cards with whitespace separation instead of nested bordered boxes, zero pill-badge clutter on static metadata (using clean `·` typographic separators), zero thick left accent stripes, and explicit empty/loading/validation states across every Query-First screen.

---

## 3. Key Product Decisions & Trade-Offs

* **Decision 1: Strict Query-First Gating Across Admin & Teacher Portals**
  * *Chosen Approach*: Keep Class, Section, and Subject filters blank on mount across Routine, Elective Registration, Mark Entry, and Tabulation (and gate Teacher Portal full schedule behind filters).
  * *Why*: Eliminates UI lag and scrolling clutter with 100–200+ students per class while making transitions from one class to the next clean.

* **Decision 2: Unifying Routine & Paper Inspector Assignment**
  * *Chosen Approach*: Consolidate Exam Routine and Examiner Assignment into one Query-First grid (`Subject | Date | Time | Room | Examiner | Deadline`) and remove the duplicate second Examiner list.
  * *Why*: Eliminates conflicting assignments and ensures deadlines and inspectors stay in sync for teachers.

* **Decision 3: Multi-Exam Safe Unpublish & Admin Preview**
  * *Chosen Approach*: Reversible `Published ⇄ Draft` toggle scoped per exam ID; recalculates global public visibility from remaining `Published` exams and adds an Admin-only test preview.
  * *Why*: Lets admins verify results safely before public release and pull back test data without disrupting other live exams.

* **Decision 4: Configurable Paired-Paper Pass Rule & `With/Without GPA` Engine**
  * *Chosen Approach*: Drive both paired-paper pass checking (`Combined` vs. `Individual Paper`) and `gradingMode` (`gpa` vs. `marks-only`) inside the shared grading core rather than creating separate UI calculators.
  * *Why*: Guarantees Tabulation, Reports, Marksheets, Student Portal, and Public Portal always produce identical numbers and pass/fail verdicts.

* **Decision 5: Shared Mail-Merge Token Engine + Client-Side Excel Processing**
  * *Chosen Approach*: Run SheetJS (`.xlsx`/`.csv`) template export/validation in the browser with row-by-row diff review, and power both Document Studio and Marksheet Studio with one shared Mail-Merge resolver.
  * *Why*: Instant zero-latency Excel validation before mutating the database, and consistent `#token` / `{{token}}` bindings across all 7+ institutional documents and marksheets.

---

## 4. Technical Architecture & Data Strategy *(Technical Reference)*

### Architecture & Component Flow

```text
┌────────────────────────────────────────────────────────────────────────────┐
│                     UNIFIED GRADING & MAIL-MERGE CORE                      │
│  ┌──────────────────────┐   ┌───────────────────────────────────────────┐  │
│  │ ERP Store & Database │   │ Shared Computation & Document Engine      │  │
│  │ - Exams (status,     │◄─►│ - Paired Paper Engine (1st + 2nd + Total, │  │
│  │   gradingMode,       │   │   Combined vs. Individual Pass setting)   │  │
│  │   routine, savedTab) │   │ - GPA & Marks-Only (No-GPA) Evaluators    │  │
│  │ - InstituteRules     │   │ - 6 Report Aggregators (Bell Curve, Fail, │  │
│  │   (pairedPassMode)   │   │   CT Breakdown, Longitudinal, Clearance)  │  │
│  │ - DocumentTemplates  │   │ - Mail-Merge Resolver ({{token}} / #field)│  │
│  │ - PublishedResults   │   │ - Excel (.xlsx) Template Builder & Parser │  │
│  └──────────┬───────────┘   └─────────────────────┬─────────────────────┘  │
└─────────────┼─────────────────────────────────────┼────────────────────────┘
              │                                     │
   ┌──────────▼────────────────┐         ┌──────────▼────────────────────┐
   │ Admin Examination Hub     │         │ Connected Portals & Studios   │
   │ 1. Setup, Rules & Publish │         │ - Teacher Portal (My Duties + │
   │    / Unpublish / Preview  │         │   Query-First Routine & Excel)│
   │ 2. Unified Routine &      │         │ - Marksheet Studio (3 Formal  │
   │    Examiners (Query Grid) │         │   Presets + JSON Context +    │
   │ 3. Electives (Query-First)│         │   Batch A4 PDF / Print)       │
   │ 4. Mark Entry & Excel Bulk│         │ - Document Studio (Mail-Merge │
   │ 5. Tabulation & 6 Reports │         │   TC, Testimonial, Admit, ID) │
   └───────────────────────────┘         │ - Public & Student Portals    │
                                         └───────────────────────────────┘
```

### Data Model & State

* **Exam & Institute Rules Extensions**:
  * Add `gradingMode?: 'gpa' | 'marks-only'` and optional `classGradingModes?: Record<string, 'gpa' | 'marks-only'>` on Exam definitions.
  * Add `pairedPaperPassPolicy?: 'combined' | 'individual-paper'` in Institute Settings so schools choose NCTB aggregate passing vs. per-paper passing.
* **Structured Paired-Paper & Transcript Context**:
  * Preserve per-paper constituent breakdowns (`paperDetails` with 1st Paper & 2nd Paper `cq/mcq/practical/ct/total/fullMarks`) inside compiled subject records so Tabulation, Longitudinal Reports, and Marksheets display both individual paper columns and combined scores cleanly.
  * Include `percentage`, `gradingMode`, `attendanceSummary`, `conductGrade`, and `teacherRemark` inside the canonical Marksheet Data Context bound to every template.
* **Mail-Merge Document Templates**:
  * Store editable Document Studio template layouts (header text, body rich blocks with `{{token}}` / `#token` placeholders, signature blocks, paper size/watermark flags) so custom layouts for Testimonials, TCs, Character Certificates, Admit Cards, Registration Cards, and Merit Awards persist across sessions.

### Interactive Component & State Mapping

* **Publish / Unpublish & Public Sync**:
  * `Publish Results Live Now` verifies a Saved Tabulation Snapshot exists, sets exam `status = 'Published'`, writes snapshot rows to `PublishedResults`, and sets `cmsConfig.isResultsPublished = true`.
  * `Unpublish to Draft` sets exam `status = 'Draft'`, deletes only that exam's rows from `PublishedResults`, and recalculates `cmsConfig.isResultsPublished` based on whether any *other* exam remains `Published`.
* **Query-First State Guard Across Views**:
  * Initialize `queryYear`, `queryClass = ''`, `querySection = ''`, and `querySubjectId = ''` across Routine & Examiners, Elective Registration, Mark Entry, and Tabulation. Changing a parent selector resets downstream selections and unmounts prior cohort rows cleanly.
* **Excel Bulk Upload Validation Pipeline**:
  * Workbook export locks column keys (`SystemID`, `Roll`, `StudentName`, `Absent`, active component heads) for one `Exam × Class × Section × Subject`.
  * Workbook import parses `.xlsx`/`.csv`, matches students by `SystemID` (with `Roll` fallback), validates numeric bounds against subject head `fullMarks`, categorizes rows into `Ready`, `Warning (unchanged)`, or `Error (out-of-range / unmatched ID)`, and applies valid rows to `MarkEntries` in one batch mutation.
* **Longitudinal & Bell-Curve Report Aggregations**:
  * **Bell Curve**: Groups compiled subject breakdowns by `subjectCode` and tallies `A+`, `A`, `A-`, `B`, `C`, `D`, `F` counts plus pass percentage and highest score.
  * **Longitudinal Progress**: Accepts 2+ selected exams for the same `Academic Year + Class + Section`, aligns each student's per-exam subject marks, totals, percentages, GPAs, and attendance into a multi-term matrix.
  * **Mail-Merge Batch Renderer**: Iterates over either a single selected student or the entire queried section, resolving `{{token}}` / `#token` placeholders against merged Student Directory + Official Tabulation records into print-ready A4 sheets.
