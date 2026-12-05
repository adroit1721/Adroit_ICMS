# Platform Stability, Session Architecture & Student Register Upgrade Plan

A senior full-stack engineering blueprint to resolve intermittent loading/logo dropouts, safely isolate upcoming session class structures from active academic operations, add guarded bulk student deletion, and overhaul the Split Export Register (PDF, Excel, and Word) while guaranteeing zero regressions across all existing ERP modules. *(Admission workflow updates are intentionally excluded for a dedicated future phase.)*

---

## User Review & Critical Decisions

> [!IMPORTANT]
> Please review these core architectural decisions before approving execution. Recommended defaults are selected to maximize stability and prevent regressions across existing school data.

- **Decision 1 — Logo & Network Resilience Strategy**: Use a three-layer shield (Server in-memory TTL cache + Same-origin cached crest proxy + Client `localStorage` branding snapshot) with an automatic inline emblem fallback whenever external CDN/network requests fail.
- **Decision 2 — Upcoming Session Class/Section/Group Model**: Keep the existing per-session class cloning foundation, **repair** the global class-name conflicts across all ERP modules via a unified **Session-Scoped Class Resolver**, and isolate Upcoming/Archived session edits from the Active Session.
- **Decision 3 — Bulk Student Delete Safety Policy (Recommended Default)**: Enforce an **Admin-only** two-step confirmation (`DELETE` phrase) and protect accounting/academic history by **blocking or skipping** students who have **Paid Invoices** or **Published Exam Results** (with an explicit secondary toggle only for removing students with zero financial/published history).
- **Decision 4 — Split Export Register PDF Engine (Recommended Default)**: Offer **instant direct PDF generation** (client-side vector/table PDF via the installed PDF engine) **plus** a dedicated clean Print Preview sheet, while upgrading Excel from formula-hacked `.csv` to native `.xlsx` and sanitizing Word `.doc` exports.

---

## 1. Overview & Core Concept

- **What It Delivers**:
  1. **Resilient Fast Boot & Persistent Brand Identity**: Pages render school name, crest, navigation, and public notices immediately even on unstable mobile/broadband links, and the institution logo never disappears.
  2. **Non-Destructive Upcoming Session Planning**: Admins can prepare next year's classes, sections, and groups (e.g., government-ordered group/section restructuring or capacity caps) inside a dedicated session view while current classes, routines, exams, and billing keep running untouched.
  3. **Safe Bulk Student Deletion**: Selected cohorts in Student Management can be deleted in a single atomic operation with media cleanup and financial/exam integrity checks.
  4. **Working Split Export Register**: Fixes the missing PDF student list, upgrades Excel export to native `.xlsx` (eliminating `="..."` formula warnings and preserving leading zeros), and hardens Word `.doc` layout and escaping.
- **Target Audience**: School Administrators, Registrars, Teachers, Students, and Public Visitors on variable-quality mobile and campus networks.
- **Key Value**: Eliminates silent UI breakages (missing logo, blank PDF printouts, session-cloning name collisions) and prevents accidental data corruption during yearly transitions or bulk operations.

---

## 2. User Experience & Visual Design

### Key User Flows

1. **Public & Portal Initial Load (Flaky Network / Cold Start)**
   - **Zero-Wait First Paint**: Public header and login pages immediately display cached school crest and institutional title (or a clean geometric school emblem SVG fallback if no image is available yet—never an empty missing space).
   - **Silent Background Refresh**: Bootstrap sync updates live data when connectivity succeeds; transient proxy or database delays do not hijack the screen with a false offline screen when valid cached branding exists.

2. **Upcoming Session Class & Section Planning (Institute Setup)**
   - **Session Switcher Bar**: Above the Classes & Sections grid, segmented session pills (`Active: 2026`, `Upcoming: 2027`, `Archived`) let the Admin switch context cleanly.
   - **One-Click Clone & Safe Edit**: Clicking *Clone to Upcoming Session* copies classes, sections, groups, and shifts into `2027`. Editing a `2027` class (e.g., removing Science/Business groups or renaming sections per government circular) affects **only `2027`**, never altering `2026` students, routines, or exams.
   - **Safe Activation Switch**: Activating `2027` transitions the active-session pointer cleanly without overwriting historical `2026` class records.

3. **Bulk Student Deletion (Student Management)**
   - Selecting checkboxes reveals `Delete Selected (N)` alongside existing Promote and Archive actions (visible only to `Admin` role).
   - Clicking opens a high-contrast confirmation dialog showing selected student count, sample names/IDs, a pre-check warning if any selected students hold Paid Invoices or Published Results, and a required `DELETE` confirmation input.

4. **Split Export Register (Student Management)**
   - Users toggle desired columns or quick presets (*Attendance Sheet*, *Guardian Contacts*, *Full Bio*), select export scope (**All Filtered Rows** or **Checked Students Only**), and trigger:
     - **Download PDF** or **Print List**: Immediately generates a paginated, portrait/landscape-adaptive register table with institution header, crest, cohort summary (`Session · Class · Group · Section`), `SL`, selected columns, and signature footer.
     - **Export Excel (`.xlsx`)**: Downloads a true Excel workbook with clean text-formatted mobile/NID/Birth Reg numbers, bold frozen headers, and auto-fit column widths (plus an option for Selected Fields vs Full Master Register).
     - **Export Word (`.doc`)**: Downloads an HTML-escaped, page-margin-aware `.doc` document with automatic landscape orientation for wide column sets and repeating table headers across pages.

### Visual Identity & Interface Standards
- **Design Language**: Retains the established ERP institutional palette (`--surface`, `--primary-container`, `--secondary`, `--error`) with crisp 1px structural borders (`Single-Elevation Depth`) and zero nested card clutter.
- **Typography & Tabular Discipline**: `Plus Jakarta Sans` headings paired with clean sans body copy and `tabular-nums` monospace alignment across student IDs, roll numbers, mobile numbers, counts, and exported register tables.
- **Zero-Broken-Image Policy**: Every crest `<img>` uses `referrerPolicy="no-referrer"`, descriptive `alt` text, and an `onError` state transition to an inline institutional SVG emblem so broken image icons never render.
- **Feedback Latency**: Export downloads, session switching, and confirmation modals respond in `<= 200ms` with explicit progress indicators for server deletions or large PDF generation.

---

## 3. Key Product Decisions, Comparative Research & Trade-Offs

### A. Network Resilience & Disappearing Logo (`crestUrl`)

| Option | Approach | Pros | Cons / Verdict |
| :--- | :--- | :--- | :--- |
| **Option 1 (Chosen)** | **3-Layer Hybrid Cache**: Server in-memory TTL cache for public branding + Same-origin cached crest proxy cached by Service Worker + Client `localStorage` branding snapshot + `onError` inline emblem fallback. | Fast SSR even during DB slowness; logo loads offline/on flaky 3G from same-origin SW cache; zero layout flash; no third-party build complexity. | Requires cache invalidation hook when Admin updates CMS branding (trivial inside CMS mutation). **Best balance of speed and reliability.** |
| **Option 2** | **Client-only `IndexedDB` / `localStorage` caching only** | Zero server change. | First-time visitors on slow networks still wait 4.5s+ on DB timeout during SSR and see blank crest on initial load. Rejected. |
| **Option 3** | **Full `@serwist/next` Precaching of dynamic routes** | Strong offline SPA shell. | High complexity with dynamic SSR + authenticated portals; risks serving stale marks/billing data if misconfigured. Overkill here. |

- **Why the logo disappears today (Verified)**: Server branding lookup races MongoDB with a 4.5s timeout and returns `null` on slowness; default `crestUrl` is `''`; Service Worker skips all cross-origin URLs (Cloudinary); and the UI conditionally hides `<img>` with no fallback when `crestUrl` is empty or fails to load.
- **Why the Offline Screen appears unexpectedly**: Current Service Worker fetch interception returns the offline fallback page on *any* navigation network/proxy timeout—even when the browser is online and cached shell assets exist—and the root layout forces dynamic DB reads on every navigation.

---

### B. Upcoming Session Class / Section / Group Architecture

> [!WARNING]
> **Critical Discovery from Codebase Audit**: Partial session-cloning (`cloneSessionStructure`) already inserts a second `AcademicClass` record with the same class `name` and a new `activeCycle`. However, **5 areas of the current codebase conflict with duplicate class names**:
> 1. Store and backend class create/update handlers still enforce **globally unique class names** (ignoring `activeCycle`), causing edits on cloned classes to fail with *"Class name already exists"*.
> 2. Switching the active school year runs a bulk sync that **overwrites `activeCycle` on every school class**, collapsing historical/upcoming session copies into duplicates.
> 3. Dropdowns across Examinations, Billing, Documents, Teacher Dashboard, and Bulk Import iterate raw `academicClasses` (producing duplicate `<option>` entries like two `Class 9` items).
> 4. `.find(c => c.name === className)` across public pages, student form, marksheets, and CSV import blindly grabs whichever session row appears first in the database instead of resolving for the target session.
> 5. Renaming a class cascades to *all* students/subjects/routines/invoices globally instead of scoping by `batchCycle` / session.

| Option | Approach | Pros | Cons / Verdict |
| :--- | :--- | :--- | :--- |
| **Option 1 (Chosen)** | **Session-Scoped Class Resolution Layer** on top of `(sessionYear, name)` uniqueness: Keep `AcademicClass` per session, scope uniqueness to `(activeCycle, name)`, replace blind `.find()` / `.map()` calls with a shared `resolveClassesForSession(classes, rules, targetSession)` helper, and separate Active vs Upcoming tabs in Institute Setup. | 100% backward compatible with existing cloned data and historical student `batchCycle` records; clean per-session editing of sections/groups; zero migration breakage. | Requires updating all class-lookup callers to use the shared session resolver (mapped in Section 4). **Safest, cleanest full-stack fix.** |
| **Option 2** | **Nested `sessionOverrides` map inside one single `AcademicClass` doc** | Never duplicates class documents. | Breaks existing `cloneSessionStructure` records already in production/DB; harder to delete or reorder classes introduced only in a new session. Rejected. |
| **Option 3** | **Full normalized relational `Session -> ClassConfig -> SectionConfig` rewrite** | Academically pure schema. | High blast radius across 15+ existing components and API routes; violates the zero-breakage constraint. Rejected. |

---

### C. Bulk Student Deletion in Student Management

| Option | Approach | Pros | Cons / Verdict |
| :--- | :--- | :--- | :--- |
| **Option 1 (Chosen)** | **Atomic Server `bulkDeleteStudents` Action** with Admin RBAC check, pre-flight ledger audit (Paid Invoices / Published Results protection), batch Cloudinary media cleanup, and single sync-version bump. | One network round-trip; prevents partial deletes; cleans Cloudinary storage; protects accounting & published transcripts from accidental corruption. | Slightly more server logic than a loop. **Production-grade and safe.** |
| **Option 2** | **Client-side loop calling single `deleteStudent`** | Minimal code. | Fires N parallel/queued HTTP requests, bumps sync N times, triggers N server refreshes, and leaves orphaned media/records on mid-loop network drop. Rejected. |

---

### D. Split Export Register (PDF Bug Fix + Excel & Word Upgrade)

| Export Format | Current Defect | Chosen Upgrade & Rationale |
| :--- | :--- | :--- |
| **PDF / Print** | `handlePrintView()` closes the modal and calls raw `window.print()` with **zero table rendering**—no student list is ever built. | **Dual Output**: (1) **Direct `.pdf` Download** via `jspdf` vector table layout (auto-pagination, crisp Bangla/Latin Unicode support, repeating headers, auto Portrait/Landscape based on column count, institution header & signature footer) **plus** (2) **Dedicated Print Portal** rendered cleanly outside `no-print` wrappers so browser print works reliably too. *(Note: Direct vector `jspdf` tables stay sharp at any zoom and handle 500+ students without browser canvas memory crashes, unlike `html-to-image` screenshots.)* |
| **Excel** | Outputs `.csv` ignoring checked checkboxes, using `="017..."` formula strings that trigger spreadsheet warnings and fail outside Excel. | Use the **already-installed `xlsx` library** to generate a real `.xlsx` workbook with explicit string cell types (`t: 's'`) for phone/NID/Birth Reg, auto-sized column widths, institution header rows, and a toggle between **Selected Columns** and **Full Master Export**. |
| **Word (`.doc`)** | No HTML escaping (`&`, `<`, `>` break markup), missing `guardianPhone` / `batchCycle` / `status`, portrait overflow on wide tables, no repeating `<thead>`. | Add strict HTML entity escaping, complete the field list, add Word `@page` landscape CSS when `> 6` columns are selected, add `thead { display: table-header-group; }`, and embed school header + cohort summary. |

---

## 4. Technical Architecture & Data Strategy *(Technical Reference)*

### System Architecture & Safe Flow Diagram

```
┌─────────────────────────────────────────────────────────────────────────────┐
│ 1. BRANDING & NETWORK RESILIENCE PIPELINE                                   │
│                                                                             │
│  CMS Update ─▶ Invalidate Server TTL Cache ─▶ MongoDB Settings              │
│                                                    │                        │
│  Browser Load ─┬─▶ SSR reads TTL Cache (fast, non-blocking)                 │
│                ├─▶ Crest <img src="/api/branding/crest?v=...">              │
│                │      └─▶ Service Worker (Stale-While-Revalidate)           │
│                │      └─▶ onError Fallback ─▶ Inline School Crest SVG       │
│                └─▶ Client Store seeds from localStorage Branding Snapshot   │
│                       └─▶ Background /api/bootstrap silent sync             │
└─────────────────────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────────────────────┐
│ 2. SESSION-SCOPED CLASS RESOLUTION ENGINE (ZERO-REGRESSION CORE)            │
│                                                                             │
│  All AcademicClass Records (keyed uniquely by [activeCycle, name])          │
│         │                                                                   │
│         ├──▶ Institute Setup (Session Tabs: Active | Upcoming | Archived)   │
│         │       └─ Edit / Add / Delete isolated to chosen session tab       │
│         │                                                                   │
│         ├──▶ Shared Resolver: resolveClassesForSession(classes, rules, yr)  │
│         │       ├─ Active Routine / Exams / Billing / Public ──▶ Active Yr  │
│         │       ├─ Student Directory Filter / Edit ────────────▶ Chosen Yr  │
│         │       └─ Promotion / Bulk Import (optional year) ────▶ Target Yr  │
│         │                                                                   │
│         └──▶ Session Activation Guard: Promotes upcoming year pointer       │
│              ONLY without overwriting distinct cloned session structures    │
└─────────────────────────────────────────────────────────────────────────────┘

┌─────────────────────────────────────────────────────────────────────────────┐
│ 3. STUDENT MANAGEMENT: BULK DELETE & SPLIT EXPORT REGISTER                  │
│                                                                             │
│  Students Register (selectedIds + filteredStudents)                         │
│     ├──▶ Bulk Delete Modal (Admin-only + "DELETE" phrase)                   │
│     │       └─▶ POST bulkDeleteStudents ─▶ Check Paid Invoices / Pub Marks  │
│     │                                  ─▶ Clean Cloudinary + DB deleteMany  │
│     │                                  ─▶ Single syncVersion bump         │
│     └──▶ Split Export Register Modal                                        │
│             ├─ Scope: Filtered Cohort OR Checked Students                   │
│             ├─ Excel (.xlsx): xlsx SheetBuilder (string-typed IDs/phones)   │
│             ├─ Word (.doc):   Escaped HTML + A4 Landscape CSS + thead       │
│             └─ PDF / Print:   Vector jsPDF Table + Dedicated Print Sheet    │
└─────────────────────────────────────────────────────────────────────────────┘
```

### Data Model & State Strategy

1. **Branding Snapshot & Crest Endpoint**
   - Cache key stores a minimal public subset (`schoolName`, `siteTitle`, `motto`, `crestUrl`, `faviconUrl`, `eiin`, `boardCode`, `headerLayout`, `isAdmissionOpen`, `isResultsPublished`, `isMaintenanceMode`, `crestVersion`) in `localStorage` and a server module-level TTL cache (e.g., 60 seconds, immediately busted on CMS save).
   - **Security Guardrail**: The same-origin crest proxy fetches only the server-configured `cmsConfig.crestUrl` from database settings (never an arbitrary query-param URL from the client) and enforces strict `https:`/`http:` URL validation and private-network IP blocking, preventing any open-proxy misuse.
   - Service Worker updates cache rules so static assets, same-origin branding endpoints, and fonts use `stale-while-revalidate` rather than immediately surfacing the offline screen on minor latency spikes; offline fallback only triggers when offline (`!navigator.onLine`) or when both network and cache miss on a page navigation.

2. **Session-Scoped `AcademicClass` Normalization**
   - **Composite Identity**: Enforce uniqueness on `(normalizedCycle, normalizedClassName)` in both client store validation and server mutation handlers (`addAcademicClass`, `updateAcademicClass`).
   - **Safe Rename & Delete Scoping**:
     - Deleting a class checks student/subject/routine collisions scoped to that class's `activeCycle` (or falls back safely if it is the sole/legacy record for that `name`).
     - Renaming a class updates linked records matching both `{ className: oldName }` and the session cycle when multiple session copies exist, preventing unintended edits to archived cohorts.
   - **Non-Destructive Year Sync**: Update `syncSchoolAcademicYearToClasses` and `syncCollegeSessionsToClasses` so they **only** update legacy un-cloned classes or explicitly active-session classes, leaving cloned upcoming/archived session blueprints intact.
   - **Subjects Compatibility Note**: `Subject.classLevel` currently references class `name` rather than class `id`, meaning subjects automatically apply to a class across sessions without forcing admins to re-enter all NCTB subjects every year (preserving all existing exams, mark entries, and routines seamlessly).

3. **Atomic Bulk Student Delete & Ledger Integrity**
   - **Pre-Delete Audit**: Server scans `invoices` (`status === 'Paid'` or `paidAmount > 0`) and `publishedResults` / `markEntries` for the submitted `studentIds`.
   - **Conflict Modes**:
     - Default *Safe Mode*: Deletes only eligible students (no paid invoices or published results) and returns a clear summary of skipped students + reasons.
     - Optional *Force Delete Profile* (explicit Admin checkbox): Deletes selected profiles while leaving immutable accounting audit references intact (or removing only unpaid draft invoices and unsubmitted draft marks), plus deletes all Cloudinary media assets in one batch and bumps `syncVersion` once.
   - **Security Guardrail**: Enforces Admin-role verification on the server, validates `studentIds` as non-empty bounded string arrays, and uses exact `$in` parameterized queries.

4. **Split Export Register Engine**
   - **Shared Field Registry**: Expand exportable fields to unify CSV/Excel, Word, and PDF columns (adding `guardianPhone`, `batchCycle`, `status`, and `shift` cleanly across all modes).
   - **PDF / Print Reliability**:
     - **Direct PDF (`jspdf`)**: Computes dynamic portrait vs landscape orientation from selected column widths, paginates cleanly with repeated table headers, handles text wrapping for addresses/names, and includes institutional branding + timestamp footer.
     - **Print View**: Mounts a dedicated React print portal (`#student-register-print-root`) with explicit `@media print` CSS rules matching existing marksheet/receipt print isolation, and keeps it mounted until `afterprint` so `window.print()` never prints an empty background.
   - **Security Guardrail**: Neutralizes formula-injection prefixes (`=`, `+`, `-`, `@`) on untrusted user strings in spreadsheet exports while preserving phone/NID leading zeros via native `.xlsx` string cells, and HTML-escapes every cell in Word/Print output.

---

### Regression Safety Matrix (Ensuring Zero Other Features Break)

| Existing Module | Potential Risk from Changes | Guardrail Built into Plan |
| :--- | :--- | :--- |
| **Examinations, Grading, Marksheets & Tabulation** | Cloned upcoming classes duplicating class dropdowns or breaking `academicClasses.find(name)` lookup on Marksheet / Tabulation sheets. | Route dropdowns through `resolveClassesForSession(academicClasses, rules, targetYear)` (deduplicated by `name`, preferring active/exam session). Legacy students without `batchCycle` fall back to the active session class definition. |
| **Class Routines & Teacher Portal** | Routine builder or Teacher dashboard showing duplicate classes or losing existing routines after upcoming session cloning. | Routine Builder & Teacher Dashboard filter `academicClasses` to the **Active Session** (`activeAcademicYear` / active HSC sessions); `ClassRoutineDay.className` remains keyed by class name so existing timetables stay 100% intact. |
| **Student Portal & Login** | Student login class dropdown listing `Class 9` twice; Student Portal failing to resolve sections/groups. | Student Login deduplicates class names; Student Portal resolves `AcademicClass` matching `student.batchCycle || activeAcademicYear` first, falling back to `name` match. |
| **Bulk CSV Import** | Importing students fails or grabs wrong class rules when upcoming and active sessions share a class name. | Bulk Import accepts optional `Session/Batch Cycle` and resolves `matchedCls` against `(batchCycle || activeAcademicYear, className)` first, preserving 100% compatibility with existing CSV templates. |
| **Billing & Monthly Fee Generation** | Bulk monthly invoice modal renders duplicate classes in target dropdown or reads next year's fee instead of current year's fee. | Billing class selector uses active-session resolved classes and matches `student.batchCycle` when resolving class fee overrides. |
| **Public Website, Notices & Result Lookup** | Cached branding showing stale emergency alerts or maintenance mode; service worker interfering with API calls. | Maintenance/Emergency flags live-update via `/api/bootstrap` and bypass long caches; `/api/branding/crest` caches only the crest image, and `/api/*` API routes remain strictly excluded from SW caching. |
| **Document Studio & Custom Reports** | Class dropdown duplicates or print CSS conflicts when adding Student Register print styles. | Document Studio class selector uses deduplicated active-session classes; Student Register print styles use a distinct isolated print-root class (`a4-register-sheet`) that never alters `.a4-marksheet-sheet`, `.a4-dual-receipt-sheet`, or `.a4-admission-slip-sheet`. |
