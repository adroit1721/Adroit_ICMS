# Implementation Plan — Custom Word/HTML Document Template Importer & Mail-Merge Mapper

## Overview
This plan introduces a **Custom Document & Marksheet Template Importer** module into the School ERP Document Studio. It allows administrators to upload custom Word (`.docx`) files, HTML templates, or design layouts for Marksheets, Testimonials, and Transfer Certificates (TCs), map custom tokens to live ERP database fields, and render/export them with zero performance impact on existing modules.

---

## Technical Approach & Architecture

1. **Parser & Ingestion Engine (`lib/template-parser.ts`)**:
   - Install `mammoth` (or lightweight `.docx` text/structure extractor) to parse uploaded `.docx` files into clean HTML snippets or structured blocks.
   - Extract raw text and token variables (e.g., `{{studentName}}`, `{{rollNumber}}`, `{{gpa}}`, `{{totalMarks}}`).

2. **Database & State Extensions (`lib/types.ts`)**:
   - Extend `MarksheetTemplate` or introduce a new `CustomDocumentTemplate` interface stored within exam/institute records:
     - `id`: string
     - `title`: string
     - `documentType`: `'marksheet' | 'testimonial' | 'transfer-certificate' | 'custom'`
     - `rawHtmlContent`: string
     - `tokenMappings`: Record<string, string>
     - `createdAt`: string

3. **Template Importer UI (`components/admin/DocumentTemplateImporterPanel.tsx`)**:
   - File upload dropzone supporting `.docx` and `.html` files.
   - Live token auto-detection inspector showing all detected placeholders.
   - Visual Variable Mappings table linking document tokens to ERP fields (`StudentName`, `FatherName`, `Class`, `Roll`, `GPA`, `GrandTotal`, etc.).

4. **Integration with Document Studio (`MarksheetDesignerPanel.tsx` & `MarksheetDocument.tsx`)**:
   - Add a new tab in Marksheet Studio: **"Custom Uploaded Templates"**.
   - Render the parsed HTML template inside the A4 print container with live data interpolation.
   - Seamlessly preserve existing presets (`Simple Table`, `BD Board Transcript`, etc.) while allowing uploaded templates to act as custom dynamic presets.

---

## Step-by-Step Execution Phases

### Step 1: Types & Parser Utility
- Add `CustomDocumentTemplate` types in `lib/types.ts`.
- Create `lib/template-parser.ts` to handle `.docx` file conversion using `mammoth` and token extraction regex.

### Step 2: Importer Panel Component
- Build `components/admin/DocumentTemplateImporterPanel.tsx` with file dropzone, HTML preview, and token mapping editor.

### Step 3: Document Studio Integration
- Update `MarksheetDesignerPanel.tsx` and `MarksheetDocument.tsx` to support rendering uploaded custom HTML templates with mail-merge context.

### Step 4: Verification & Build
- Run TypeScript checks, linting, and production build verification to ensure 100% type safety and zero bundle bloat.
