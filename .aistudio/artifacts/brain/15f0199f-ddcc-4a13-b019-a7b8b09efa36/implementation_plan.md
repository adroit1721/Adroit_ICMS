# Native Custom Table & A4 Layout Studio (with BD Board Academic Transcript Preset)

This upgrade replaces the heavy `.docx` runtime parser with a fast, JSON-driven **Native Custom Table & A4 Layout Builder** across **Marksheet Studio** and **Document Studio**, and introduces your **Bangladeshi Secondary School Board-Style Academic Transcript** as a dedicated native built-in marksheet preset. Administrators keep all classic layouts while gaining full control to customize Student Bio rows and columns, reorder or group Marks table columns, build mergeable `N × M` custom tables, format certificate letters, and save reusable named templates across examinations.

---

### User Review & Critical Decisions

> [!IMPORTANT]
> Your attached **Bangladeshi Secondary School Board-Style Academic Transcript** PDF is now incorporated directly into this plan as a crisp, native built-in A4 preset alongside the custom layout builder. Reply **Proceed** if everything below matches what you want built.

* **Confirmed Decision 1 — Remove Word (`.docx`) Conversion Engine:** Remove `mammoth` and the browser `.docx`-to-HTML importer completely so bundle size stays lean, live rendering is instantaneous (`<5 ms`), and A4 batch pagination never breaks.
* **Confirmed Decision 2 — New Built-In Preset (`BD Board Academic Transcript`):** Encode the attached Bangladeshi Secondary Board-style layout natively—complete with double navy outer frame, institutional header (`Upazila`, `District`, `EIIN`, `School Code`), 3-zone sub-header (`Serial No.` / `Student ID` + Monogram & boxed `ACADEMIC TRANSCRIPT` + 7-tier `A+` to `F` Grading Scale), colon-aligned 2-group Bio section (`Type of Student`, `Merit Position`, etc.), 12-column marks table with `SL. No.`, `GPA (without additional subject)` core-row vertical merge, `Additional Subject :` + `GP above 2` band, full-height `GPA` vertical merge, 4-box Summary Strip (with admin-toggleable `Working Days` & `Days Present`), remarks rule, publication date, and triple signatures (`Guardian's Signature`, `Class Teacher's Signature`, `Headmaster / Principal`).
* **Confirmed Decision 3 — Full Custom Marksheet Table Controls:** Support a configurable **Student Bio Row/Column Matrix** (editable rows, fields, labels, and column spans), a **Marks Table Column & Grouped Header Designer** (column order, header labels, optional grouped super-headers, combined 1st/2nd paper display mode), and arbitrary **Custom `N × M` Table Blocks** with horizontal and vertical cell merging.
* **Confirmed Decision 4 — Document Studio Visual Letter & Table Builder:** Upgrade Transfer Certificates, Testimonials, Character Certificates, Registration Cards, and Merit Distinctions with a **Visual Letter Builder** (formatting toolbar, 1-click live ERP variable insertion, letterhead/seal toggles) plus inline **Custom `N × M` Table Blocks**.
* **Confirmed Decision 5 — Reusable Named Preset Library:** Save any administrator-crafted Marksheet or Document design as a named custom preset stored centrally in institutional JSON settings so it can be applied across any examination or certificate workflow.

---

### 1. Overview & Core Concept

* **What It Does:** Delivers a zero-dependency A4 Layout & Table Composer natively inside **Marksheet Studio** and **Document Studio**, paired with the newly added **BD Board Academic Transcript** preset. Admins can print authentic board-style transcripts out of the box or tailor every bio row, table column, grouped header, custom grid table, and certificate paragraph directly in the browser.
* **Target Audience / Persona:** School administrators, examination controllers, and academic office staff managing term results, SSC/board-style academic transcripts, leaving certificates (TCs), and student testimonials.
* **Key Value:**
  * **Board-Authentic Output Out of the Box:** The new Bangladeshi Board Academic Transcript matches standard secondary school transcripts down to vertical GPA cell spans, `GP above 2` optional subject calculation, and colon-aligned candidate metadata.
  * **Zero Performance Penalty:** Pure JSON templates (`~4–10 KB`) replace multi-megabyte Word binaries and parsing dependencies, enabling effortless batch A4 printing for entire sections.
  * **True Layout & Table Freedom:** Built-in support for custom bio tables, grouped marks headers, merged `N × M` custom cells, and admin-toggleable attendance summary boxes without touching HTML or Word macros.

---

### 2. User Experience & Visual Design

* **Key User Flows:**
  1. **Using the New `BD Board Academic Transcript` Preset:**
     * Admin opens **Examination → Marksheet Studio** and selects **BD Board Academic Transcript** from the preset switcher.
     * **Header & Grading Tier:** Renders the double-bordered A4 portrait sheet with the school name, `Upazila / District / EIIN / School Code` line, exam title, left metadata (`Serial No.` + `Student ID`), center school crest above the bordered `ACADEMIC TRANSCRIPT` title box, and right-aligned 3-column Board Grading Scale (`Letter Grade`, `Class Interval (%)`, `Grade Point` from `A+` `80–100` / `5.00` down to `F` `00–32` / `0.00`).
     * **Admin Optional Controls for Board Transcript:** Inside the studio panel, admin can toggle optional fields including **Working Days** and **Days Present** in the 4-box Summary Strip (auto-calculated from ERP attendance or entered as an exam-wide working-days count, cleanly collapsing the strip when hidden), customize the `Serial No.` prefix, edit school `EIIN` / `School Code` / `Upazila` / `District`, toggle `Type of Student` (`Regular` / `Irregular`), and configure **Remarks** and **Publication Date**.
     * **12-Column Marks & Vertical GPA Spans:** Compulsory subjects populate `SL. No.`, `Sub. Code`, `Name of Subjects`, `Full Marks`, `CQ / Written`, `MCQ`, `Prac.`, `Total Marks`, `Letter Grade`, and `Grade Point` (rendering `-` for non-applicable assessment components). Column 11 (`GPA (without additional subject)`) spans vertically across all compulsory subject rows, while Column 12 (`GPA`) spans vertically from row 1 through the `Additional Subject :` subheader and 4th-subject row—showing `GP above 2` in Column 11 for the optional subject.
  2. **Customizing Any Bio, Marks, or `N × M` Table:**
     * **Bio Matrix Editor:** Admin adds, reorders, or edits candidate detail rows, picks tokens (`{{studentName}}`, `{{fatherName}}`, `{{motherName}}`, `{{dob}}`, `{{registrationNo}}`, `{{studentType}}`, `{{className}}`, `{{section}}`, `{{group}}`, `{{roll}}`, `{{session}}`, `{{meritPosition}}`), sets cell `colSpan`, and switches between bordered grid style and colon-aligned board transcript style.
     * **Marks Table Schema Editor:** Admin reorders columns (`SL. No.`, `Sub. Code`, `Subject`, `Full`, `Pass`, `CT`, `CQ`, `MCQ`, `Prac.`, `Total`, `Highest`, `Grade`, `GP`, `GPA w/o 4th`, `Overall GPA`), renames headers, optionally adds **Grouped Super-Headers** (spanning contiguous columns), and chooses combined paper merge behavior.
     * **Custom `N × M` Table & Rich Block Composer:** Admin inserts custom tables above/below the header, marks table, summary strip, or signature footer—configuring exact rows/columns, merging cells (`Merge Right` / `Merge Down` / `Split`), setting alignment/borders, and dropping `{{tokens}}` into any cell.
  3. **Designing Certificates in Document Studio & Saving Reusable Presets:**
     * Admin opens **Document Studio**, picks `Registration Card`, `Transfer Certificate`, `Character Certificate`, `Testimonial`, `Merit Distinction`, or `Custom Certificate`, and uses the **Visual Letter Builder** (bold, italic, underline, alignment, font size, 1-click **Insert ERP Token** bar, seal/watermark toggles) plus attached **Custom `N × M` Table Blocks**.
     * Clicking **Save as Custom Preset** saves any Marksheet or Document design into the **Reusable Preset Library**, making it selectable in 1 click across future exams.

* **Visual Identity & Theme:**
  * *Aesthetic Direction:* Crisp enterprise SaaS workspace paired with authoritative Bangladeshi secondary board print typography—matching `Plus Jakarta Sans` UI controls, serif editorial institutional headings (`Lora` / `Georgia` inside the `BD Board Academic Transcript` preset), and strict `tabular-nums` alignment across every mark, grade interval, and GPA cell.
  * *Color & Surface Discipline (60-30-10):* Neutral `#FAF8FF` / `#FFFFFF` clean A4 paper canvas (60%), subtle slate-blue board shading (`#E2E8F0` / `#EEF4FA`) and crisp `1px` structural borders `#1E3A5F` / `#CBD5E1` (30%), and deep navy / terracotta primary triggers `#1E3A5F` / `#9A3412` (10%). Semantic emerald (`#16A34A`) and crimson (`#DC2626`) remain paired with explicit `PASSED` / `FAILED` labels.
  * *Print & Zero-Clutter Standards:* Single-line `whitespace-nowrap` action buttons in natural title-case, single-level studio panels, and strict A4 portrait `@media print` sizing (`210mm` frame protection) so the double navy border, 12-column table, 4-box summary bar, and 3-signature footer always stay on a single A4 page without horizontal clipping.

* **Interactive Feedback & Motion:**
  * Instantaneous (`<16 ms`) live A4 canvas updates on every preset switch, attendance-box toggle, cell merge, column reorder, or bio field edit.
  * Clear empty states for newly created preset slots, inline delete confirmations, and real save feedback banners backed by MongoDB institutional state.

---

### 3. Key Product Decisions & Trade-Offs

* **Decision 1 — Native React Preset for `BD Board Academic Transcript` + Editable Schema Extensions:**
  * *Chosen Approach:* Implement the attached Bangladeshi Board Transcript as a first-class built-in preset (`bd-academic-transcript`) with configurable toggles (such as showing/hiding `Working Days` & `Days Present`, editing school `EIIN` / `School Code` / `Upazila` / `District`, `Serial No.` prefix, grading scale visibility, and custom `N × M` add-on blocks), while allowing admins to switch into full custom Bio/Marks builders anytime.
  * *Why:* Guarantees pixel-accurate vertical GPA `rowSpan` merging, exact `Additional Subject :` / `GP above 2` alignment, and colon-aligned metadata right out of the box—things generic drag-and-drop builders often struggle to align cleanly on A4 paper.
  * *Alternatives Considered:* Representing the board transcript purely as raw static HTML or `.docx` mail-merge (rejected because dynamic subject counts, optional 4th subjects, and conditional Working Days boxes require live tabular React logic).
* **Decision 2 — Declarative JSON Schemas Instead of `.docx` Engine:**
  * *Chosen Approach:* Remove `mammoth` and Word file parsing completely; store custom bio rows, column orders, super-header groups, `N × M` merge grids, and formatted certificate paragraphs as lightweight JSON.
  * *Why:* Zero parsing latency, no XSS surface from imported HTML, crisp vector print borders, and reliable batch section printing.
* **Decision 3 — Cell Merge via Explicit Grid Span Coordinates:**
  * *Chosen Approach:* Store custom `N × M` table cells with `rowSpan`, `colSpan`, `hidden`, `isHeader`, `align`, and `content` (`{{token}}` enabled).
  * *Why:* Intuitive `Merge Right`, `Merge Down`, and `Split` controls that compile directly into valid semantic HTML tables.

---

### 4. Technical Architecture & Data Strategy *(Technical Reference)*

```
┌───────────────────────────────────────────────────────────────────────────┐
│                    ERP Persistence & Preset Store                         │
│   cmsConfig.customMarksheetPresets[]   cmsConfig.customDocumentPresets[]  │
│   cmsConfig.schoolMeta (eiin, schoolCode, upazila, district)              │
│   exam.marksheetTemplate (presetId, optional boxes, custom schema blocks) │
└───────────────────────────────┬───────────────────────┬───────────────────┘
                                │                       │
               ┌────────────────▼──────────┐  ┌─────────▼───────────────────┐
               │  Marksheet Studio         │  │  Document Studio            │
               │  - Built-In Preset Picker │  │  - Reusable Preset Picker   │
               │    (incl. BD Board Style) │  │  - Visual Letter Toolbar    │
               │  - Optional Admin Boxes   │  │  - Custom N x M Table Grid  │
               │    (Working/Present Days) │  │  - Token Insertion Chips    │
               │  - Bio Matrix Editor      │  │                             │
               │  - Marks Column & Group   │  │                             │
               │    Designer               │  │                             │
               │  - N x M Table Composer   │  │                             │
               └────────────────┬──────────┘  └─────────┬───────────────────┘
                                │                       │
               ┌────────────────▼──────────┐  ┌─────────▼───────────────────┐
               │  Live A4 Marksheet        │  │  Live A4 Certificate        │
               │  Renderer                 │  │  Renderer                   │
               │  - BD Board Transcript    │  │  - Single or Batch A4 Print │
               │    (12-Col + GPA Spans +  │  │  - Live Token Interpolation │
               │     4th Sub GP above 2)   │  │  - Custom Tables & QR Verify│
               │  - Simple / Custom Tables │  │                             │
               └───────────────────────────┘  └─────────────────────────────┘
```

* **Data Model & State:**
  * **Built-In Preset Extension (`bd-academic-transcript`):** Extends template preset options alongside `simple-table`, `bd-school-term`, and `custom-builder`, adding toggles for `showWorkingDaysBox`, `showDaysPresentBox`, `examWorkingDays` (default fallback when daily attendance logs aren't recorded), `showGradingScale`, `serialPrefix`, `showAdditionalSubjectBand`, and institutional board metadata (`eiin`, `schoolCode`, `upazila`, `district`).
  * **GPA Without Additional Subject & `GP above 2` Calculation:** Reuses existing exam tabulation logic to compute both compulsory-only GPA (for Column 11's core-row `rowSpan`) and final overall GPA including 4th-subject bonus `max(0, gp - 2)` (displayed in Column 11 of the optional subject row as `GP above 2` and Column 12's full-height `GPA` span).
  * **`BioTableRowSchema` / `BioTableCellSchema`:** Ordered matrix supporting colon-aligned or bordered cell layouts, custom labels, dynamic `{{token}}` bindings, and `colSpan`.
  * **`MarksTableGroupHeaderSchema`:** Contiguous super-header groups layered above reordered marks columns, dynamically adjusting `colSpan` when columns are hidden or reordered.
  * **`CustomTableBlockSchema` & `LetterBlockSchema`:** Shared `N × M` mergeable grid tables (used in both studios) plus structured rich-paragraph blocks for Document Studio.
  * **`NamedMarksheetPreset` & `NamedDocumentPreset`:** Saved centrally in `cmsConfig` and synced via ERP configuration mutations so presets work across every exam and certificate view.
  * **Cleanup of Deprecated Word Engine:** Uninstall `mammoth`, delete the `.docx` template parser and Word importer component, and remove obsolete `custom-uploaded` / raw HTML branches.

* **Interactive Component & State Mapping:**
  * **Preset Switcher → Studio Draft State:** Selecting **BD Board Academic Transcript** immediately loads the double-navy-border layout, switches the Marks Table into the 12-column board format with vertical GPA spans, and exposes dedicated toggles for **Working Days**, **Days Present**, **Board Grading Scale**, and **School EIIN/Code** overrides.
  * **Attendance Summary Controls → 4-Box Summary Strip:** Toggling **Show Working Days** or **Show Days Present** in Marksheet Studio dynamically adds/removes those columns from the summary strip (`Total Marks Obtained` and `Result Status` always remain visible and expand smoothly to fill the width).
  * **Bio Matrix & Marks Column Designers → Custom Renderer:** Edits to rows, `colSpan`, column order, or grouped super-headers mutate draft state synchronously and update the live A4 preview immediately.
  * **Visual `N × M` Table Composer → Shared Block State:** Cell selection enables direct text/token editing, header toggles, **Merge Right**, **Merge Down**, **Split Cell**, and row/column addition or deletion with bounds guards.
  * **Preset Manager → Persistence API:** Saving, duplicating, applying, or deleting a named preset calls `updateCMSConfig` (and optionally `updateExam`) with loading feedback, optimistic preview updates, and error handling.
