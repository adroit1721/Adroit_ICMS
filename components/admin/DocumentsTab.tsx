'use client';

import React, { useEffect, useMemo, useState } from 'react';
import {
  Printer,
  FileText,
  CreditCard,
  BadgeCheck,
  Grid3X3,
  ClipboardCheck,
  Award,
  ShieldCheck,
  UserCheck,
  Wand2,
  Save,
  RotateCcw,
  Layers,
  Filter,
  Sparkles,
  Plus,
  Trash2,
  ArrowUp,
  ArrowDown,
  AlignLeft,
  AlignCenter,
  AlignRight,
  AlignJustify,
  Bold,
  Italic,
  Underline,
  BookmarkCheck,
  Stamp,
} from 'lucide-react';
import { useERPStore } from '@/lib/store';
import { compileStudentExamRecord, computeClassAndSectionMeritRanks } from '@/lib/grading-engine';
import {
  deduplicateClassesByName,
  findAcademicClassForContext,
  getEffectiveSectionsForClassGroup,
} from '@/lib/academic-helpers';
import {
  buildMailMergeContext,
  DEFAULT_MAIL_MERGE_TEMPLATES,
  MAIL_MERGE_TOKENS,
  resolveMailMergeText,
} from '@/lib/mail-merge';
import { createUid } from '@/lib/custom-table-utils';
import { MARKSHEET_FONT_OPTIONS, resolveMarksheetFontCss } from '@/lib/marksheet-fonts';
import { generateQrDataUrl } from '@/lib/qr';
import {
  LetterParagraphBlock,
  MailMergeDocTemplate,
  MarksheetFontId,
  NamedDocumentPreset,
  Student,
} from '@/lib/types';
import CustomTableComposer from '@/components/admin/CustomTableComposer';
import CustomTableBlockRenderer from '@/components/common/CustomTableBlockRenderer';

export type DocType =
  | 'student-id-card'
  | 'admit-card'
  | 'registration-card'
  | 'seat-plan'
  | 'attendance-sheet'
  | 'transfer-certificate'
  | 'character-certificate'
  | 'testimonial'
  | 'merit-award'
  | 'custom-template';

const MAIL_MERGE_DOC_TYPES: DocType[] = [
  'registration-card',
  'transfer-certificate',
  'character-certificate',
  'testimonial',
  'merit-award',
  'custom-template',
];

function getResolvedLetterBlocks(tpl: MailMergeDocTemplate): LetterParagraphBlock[] {
  if (Array.isArray(tpl.letterBlocks) && tpl.letterBlocks.length > 0) {
    return tpl.letterBlocks;
  }
  return (tpl.bodyParagraphs || []).map((text, idx) => ({
    id: `para-${tpl.docType}-${idx}`,
    text,
    align: 'justify',
    fontSizePx: tpl.fontSizePx || 15,
  }));
}

export default function DocumentsTab() {
  const { isHydrated } = useERPStore();
  return <DocumentsTabInner key={isHydrated ? 'hydrated' : 'ssr'} />;
}

function DocumentsTabInner() {
  const { state, updateCMSConfig } = useERPStore();
  const { students, cmsConfig, exams, subjects, academicClasses, instituteRules, markEntries } = state;

  const activeYear = instituteRules?.activeAcademicYear || new Date().getFullYear().toString();
  const combinePairedPapers = instituteRules?.combinePairedPapersInResult ?? true;
  const pairedPaperPassPolicy = instituteRules?.pairedPaperPassPolicy ?? 'combined';

  const [selectedExamId, setSelectedExamId] = useState(exams[0]?.id || '');
  const currentExam = exams.find((e) => e.id === selectedExamId) || exams[0];

  const [activeDoc, setActiveDoc] = useState<DocType>('student-id-card');
  const [queryYear, setQueryYear] = useState<string>(activeYear);
  const [queryClass, setQueryClass] = useState<string>('');
  const [querySection, setQuerySection] = useState<string>('ALL');
  const [selectedStudentId, setSelectedStudentId] = useState<string>('');
  const [batchPrintSection, setBatchPrintSection] = useState(false);

  const [examHall, setExamHall] = useState('Hall B (Main Campus Wing)');
  const [examDate, setExamDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [tcReason, setTcReason] = useState('Guardian transfer / relocation');

  // Document Customization State
  const [customHeaderTag, setCustomHeaderTag] = useState('Recognized Institutional Document');
  const [customSignatoryName, setCustomSignatoryName] = useState(cmsConfig.principalName);
  const [customSignatoryTitle, setCustomSignatoryTitle] = useState(cmsConfig.principalDesignation);
  const [showWatermark, setShowWatermark] = useState(true);

  // Visual Letter & Table Builder State
  const [showMergeEditor, setShowMergeEditor] = useState(false);
  const [editorSubTab, setEditorSubTab] = useState<'letter' | 'tables' | 'presets'>('letter');
  const [tokenSyntax, setTokenSyntax] = useState<'mustache' | 'hash'>('mustache');
  const [focusedBlockId, setFocusedBlockId] = useState<string | null>(null);
  const [templateDrafts, setTemplateDrafts] = useState<Record<string, MailMergeDocTemplate>>(() => ({
    ...DEFAULT_MAIL_MERGE_TEMPLATES,
    ...(cmsConfig.documentTemplates || {}),
  }));
  const [savedDocPresets, setSavedDocPresets] = useState<NamedDocumentPreset[]>(
    () => cmsConfig.customDocumentPresets || []
  );
  const [docPresetNameInput, setDocPresetNameInput] = useState('');
  const [toastMsg, setToastMsg] = useState<string | null>(null);
  const [qrMap, setQrMap] = useState<Record<string, string>>({});

  useEffect(() => {
    setSavedDocPresets(cmsConfig.customDocumentPresets || []);
  }, [cmsConfig.customDocumentPresets]);

  useEffect(() => {
    if (!cmsConfig.documentTemplates) return;
    setTemplateDrafts((prev) => ({
      ...DEFAULT_MAIL_MERGE_TEMPLATES,
      ...(cmsConfig.documentTemplates || {}),
      ...prev,
    }));
  }, [cmsConfig.documentTemplates]);

  const showToast = (msg: string) => {
    setToastMsg(msg);
    setTimeout(() => setToastMsg(null), 3200);
  };

  const yearOptions = useMemo(() => {
    const years = new Set<string>([activeYear]);
    for (const s of students) {
      if (s.batchCycle) years.add(s.batchCycle);
    }
    for (const ex of exams) {
      if (ex.academicYear) years.add(ex.academicYear);
    }
    return Array.from(years).sort();
  }, [activeYear, students, exams]);

  const uniqueDocClasses = useMemo(
    () =>
      deduplicateClassesByName(
        academicClasses,
        queryYear === 'ALL' ? undefined : queryYear,
        instituteRules
      ),
    [academicClasses, queryYear, instituteRules]
  );

  const queriedClassObj = findAcademicClassForContext(
    academicClasses,
    queryClass,
    queryYear === 'ALL' ? undefined : queryYear,
    instituteRules
  );
  const queriedSections = queriedClassObj
    ? getEffectiveSectionsForClassGroup(queriedClassObj, 'All')
    : [];

  const cohortStudents = useMemo(() => {
    if (!queryClass) return [];
    return students
      .filter((s) => {
        const allowStatus =
          activeDoc === 'transfer-certificate'
            ? s.status === 'Active' || s.status === 'Transferred'
            : s.status === 'Active';
        if (!allowStatus) return false;
        if (s.className !== queryClass) return false;
        if (queryYear && queryYear !== 'ALL' && s.batchCycle && s.batchCycle !== queryYear) {
          return false;
        }
        if (querySection !== 'ALL' && s.sectionName !== querySection) return false;
        return true;
      })
      .sort((a, b) => a.rollNumber - b.rollNumber);
  }, [students, queryClass, queryYear, querySection, activeDoc]);

  const effectiveSelectedStudent =
    cohortStudents.find((s) => s.id === selectedStudentId) || cohortStudents[0] || null;

  const isCohortDoc = activeDoc === 'seat-plan' || activeDoc === 'attendance-sheet';
  const targetRenderStudents: Student[] = useMemo(() => {
    if (!queryClass) return [];
    if (isCohortDoc || batchPrintSection) return cohortStudents;
    return effectiveSelectedStudent ? [effectiveSelectedStudent] : [];
  }, [queryClass, isCohortDoc, batchPrintSection, cohortStudents, effectiveSelectedStudent]);

  // Precompute ranked exam records if needed for testimonial / merit award / registration card
  const rankedResultMap = useMemo(() => {
    if (!currentExam) return new Map();
    const saved = currentExam.savedTabulation?.records || [];
    if (saved.length > 0) {
      return new Map(saved.map((r) => [r.studentId, r]));
    }
    const sent = markEntries.filter((m) => m.examId === currentExam.id && m.isSentToTabulation);
    const source = sent.length > 0 ? sent : markEntries.filter((m) => m.examId === currentExam.id);
    const compiled = cohortStudents.map((stu) =>
      compileStudentExamRecord(stu, currentExam, subjects, source, {
        combinePairedPapers,
        pairedPaperPassPolicy,
      })
    );
    const ranked = computeClassAndSectionMeritRanks(compiled);
    return new Map(ranked.map((r) => [r.studentId, r]));
  }, [currentExam, markEntries, cohortStudents, subjects, combinePairedPapers, pairedPaperPassPolicy]);

  // Generate verification QR data URLs for visible render targets
  useEffect(() => {
    let active = true;
    const targets = targetRenderStudents.slice(0, 60);
    if (targets.length === 0) return;

    Promise.all(
      targets.map(async (stu) => {
        const res = rankedResultMap.get(stu.id);
        const payload = `INST:${cmsConfig.eiin || 'ERP'}|DOC:${activeDoc}|SYS:${stu.systemId}|ROLL:${stu.rollNumber}|EXAM:${currentExam?.id || 'NONE'}|GPA:${res ? res.finalGPA.toFixed(2) : 'NA'}`;
        const url = await generateQrDataUrl(payload);
        return [stu.id, url] as const;
      })
    ).then((entries) => {
      if (!active) return;
      const next: Record<string, string> = {};
      for (const [id, url] of entries) {
        if (url) next[id] = url;
      }
      setQrMap(next);
    });

    return () => {
      active = false;
    };
  }, [targetRenderStudents, rankedResultMap, cmsConfig.eiin, activeDoc, currentExam?.id]);

  const activeMergeTemplate: MailMergeDocTemplate =
    templateDrafts[activeDoc] ||
    DEFAULT_MAIL_MERGE_TEMPLATES[activeDoc] ||
    DEFAULT_MAIL_MERGE_TEMPLATES.testimonial;

  const activeLetterBlocks = useMemo(
    () => getResolvedLetterBlocks(activeMergeTemplate),
    [activeMergeTemplate]
  );

  const updateActiveMergeTemplate = (patch: Partial<MailMergeDocTemplate>) => {
    setTemplateDrafts((prev) => ({
      ...prev,
      [activeDoc]: {
        ...(prev[activeDoc] || activeMergeTemplate),
        ...patch,
      },
    }));
  };

  const commitLetterBlocks = (nextBlocks: LetterParagraphBlock[]) => {
    updateActiveMergeTemplate({
      letterBlocks: nextBlocks,
      bodyParagraphs: nextBlocks.map((b) => b.text),
    });
  };

  const handleUpdateBlock = (blockId: string, patch: Partial<LetterParagraphBlock>) => {
    const next = activeLetterBlocks.map((b) =>
      b.id === blockId ? { ...b, ...patch } : b
    );
    commitLetterBlocks(next);
  };

  const handleAddBlock = () => {
    const newBlk: LetterParagraphBlock = {
      id: createUid('para'),
      text: 'Enter certificate paragraph text and click any field token to insert dynamic student data.',
      align: 'justify',
      fontSizePx: activeMergeTemplate.fontSizePx || 15,
    };
    const next = [...activeLetterBlocks, newBlk];
    commitLetterBlocks(next);
    setFocusedBlockId(newBlk.id);
  };

  const handleMoveBlock = (idx: number, dir: -1 | 1) => {
    const targetIdx = idx + dir;
    if (targetIdx < 0 || targetIdx >= activeLetterBlocks.length) return;
    const next = [...activeLetterBlocks];
    const [moved] = next.splice(idx, 1);
    next.splice(targetIdx, 0, moved);
    commitLetterBlocks(next);
  };

  const handleDeleteBlock = (blockId: string) => {
    if (activeLetterBlocks.length <= 1) return;
    const next = activeLetterBlocks.filter((b) => b.id !== blockId);
    commitLetterBlocks(next);
    if (focusedBlockId === blockId) setFocusedBlockId(next[0]?.id || null);
  };

  const handleInsertToken = (insertedText: string) => {
    const targetId =
      focusedBlockId && activeLetterBlocks.some((b) => b.id === focusedBlockId)
        ? focusedBlockId
        : activeLetterBlocks[activeLetterBlocks.length - 1]?.id;

    if (!targetId) return;
    const next = activeLetterBlocks.map((b) =>
      b.id === targetId
        ? {
            ...b,
            text: b.text
              ? `${b.text}${b.text.endsWith(' ') || b.text.endsWith('\n') ? '' : ' '}${insertedText}`
              : insertedText,
          }
        : b
    );
    commitLetterBlocks(next);
  };

  const handleSaveMergeTemplate = () => {
    updateCMSConfig({
      documentTemplates: templateDrafts,
      customDocumentPresets: savedDocPresets,
    });
    showToast(`Saved "${activeMergeTemplate.title}" layout to Institutional Settings.`);
  };

  const handleResetMergeTemplate = () => {
    const def = DEFAULT_MAIL_MERGE_TEMPLATES[activeDoc];
    if (!def) return;
    setTemplateDrafts((prev) => ({
      ...prev,
      [activeDoc]: def,
    }));
    showToast(`Restored default layout for "${def.title}". Click Save Template to persist.`);
  };

  const handleSaveAsDocPreset = () => {
    const cleanName = docPresetNameInput.trim();
    if (!cleanName) {
      showToast('Enter a name for the Document Preset before saving.');
      return;
    }
    const existing = savedDocPresets.find(
      (p) => p.name.toLowerCase() === cleanName.toLowerCase()
    );
    const presetId = existing ? existing.id : createUid('docpreset');
    const newPreset: NamedDocumentPreset = {
      id: presetId,
      name: cleanName,
      docType: activeDoc,
      template: {
        ...activeMergeTemplate,
        letterBlocks: activeLetterBlocks,
        activePresetId: presetId,
        activePresetName: cleanName,
        updatedAt: new Date().toISOString(),
      },
      updatedAt: new Date().toISOString(),
    };
    const nextPresets = existing
      ? savedDocPresets.map((p) => (p.id === existing.id ? newPreset : p))
      : [...savedDocPresets, newPreset];
    setSavedDocPresets(nextPresets);
    updateActiveMergeTemplate({ activePresetId: presetId, activePresetName: cleanName });
    updateCMSConfig({ customDocumentPresets: nextPresets });
    setDocPresetNameInput('');
    showToast(`Saved reusable document preset "${cleanName}".`);
  };

  const handleApplyDocPreset = (preset: NamedDocumentPreset) => {
    updateActiveMergeTemplate({
      ...preset.template,
      docType: activeDoc,
      activePresetId: preset.id,
      activePresetName: preset.name,
    });
    showToast(`Applied document preset "${preset.name}" to ${activeMergeTemplate.title}.`);
  };

  const handleDeleteDocPreset = (presetId: string) => {
    const target = savedDocPresets.find((p) => p.id === presetId);
    const nextPresets = savedDocPresets.filter((p) => p.id !== presetId);
    setSavedDocPresets(nextPresets);
    updateCMSConfig({ customDocumentPresets: nextPresets });
    showToast(`Deleted document preset "${target?.name || presetId}".`);
  };

  const getRoutineRowsForStudent = (stu: Student) => {
    const examRoutineAll = currentExam?.examRoutine || [];
    const classFiltered = examRoutineAll.filter(
      (slot) =>
        slot.className === stu.className &&
        (!slot.sectionName || slot.sectionName === 'Common' || slot.sectionName === stu.sectionName)
    );
    return classFiltered.length > 0 ? classFiltered : examRoutineAll;
  };

  const docTabs: Array<{ id: DocType; label: string; icon: React.ComponentType<{ className?: string }> }> = [
    { id: 'student-id-card', label: '1. Student ID Card', icon: CreditCard },
    { id: 'admit-card', label: '2. Admit Card + Routine', icon: BadgeCheck },
    { id: 'registration-card', label: '3. Registration Card', icon: UserCheck },
    { id: 'seat-plan', label: '4. Exam Seat Plan', icon: Grid3X3 },
    { id: 'attendance-sheet', label: '5. Attendance Register', icon: ClipboardCheck },
    { id: 'transfer-certificate', label: '6. Transfer Certificate (TC)', icon: FileText },
    { id: 'character-certificate', label: '7. Character Certificate', icon: ShieldCheck },
    { id: 'testimonial', label: '8. Academic Testimonial', icon: Award },
    { id: 'merit-award', label: '9. Merit Distinction', icon: Award },
    { id: 'custom-template', label: '10. Custom Certificate / Letter', icon: Sparkles },
  ];

  const isMailMergeDoc = MAIL_MERGE_DOC_TYPES.includes(activeDoc);

  return (
    <div className="flex flex-col w-full space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 no-print">
        <div>
          <span className="font-label-sm text-label-sm uppercase tracking-wider text-primary-container font-semibold">
            Document Studio Pro &amp; Custom Layout Builder
          </span>
          <h1 className="font-headline-lg text-headline-lg text-on-surface tracking-tight font-bold">
            ID Cards, Admit Cards, Seat Plans &amp; Custom Certificates
          </h1>
          <p className="font-body-md text-body-md text-on-surface-variant mt-0.5">
            Design custom certificates, transfer letters, and N &times; M tabular forms with dynamic mail-merge tokens and reusable presets.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start md:self-auto">
          <button
            type="button"
            onClick={() => {
              if (!isMailMergeDoc) {
                setActiveDoc('custom-template');
                setShowMergeEditor(true);
              } else {
                setShowMergeEditor((v) => !v);
              }
            }}
            className={`inline-flex items-center gap-2 px-4 py-2.5 rounded-xl font-bold text-xs border cursor-pointer whitespace-nowrap ${
              showMergeEditor
                ? 'bg-secondary text-on-secondary border-secondary'
                : 'bg-surface-container-low text-on-surface border-outline-variant/30 hover:bg-surface-container'
            }`}
          >
            <Wand2 className="w-4 h-4" />
            <span>
              {showMergeEditor ? 'Hide Visual Letter & Table Builder' : 'Open Visual Letter & Table Builder'}
            </span>
          </button>
          <button
            type="button"
            disabled={targetRenderStudents.length === 0}
            onClick={() => window.print()}
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-primary-container hover:bg-primary disabled:opacity-45 text-on-primary font-bold text-xs shadow-md cursor-pointer whitespace-nowrap"
          >
            <Printer className="w-4 h-4" />
            <span>
              Print {batchPrintSection && !isCohortDoc ? `Batch (${targetRenderStudents.length})` : 'Document (A4)'}
            </span>
          </button>
        </div>
      </div>

      {toastMsg && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-900 text-xs font-semibold no-print">
          {toastMsg}
        </div>
      )}

      {/* Document Type Selector Ribbon */}
      <div className="rounded-2xl bg-surface-container-lowest border border-outline-variant/25 p-3 flex flex-wrap gap-2 no-print">
        {docTabs.map((doc) => {
          const Icon = doc.icon;
          return (
            <button
              key={doc.id}
              type="button"
              onClick={() => {
                setActiveDoc(doc.id);
                if (doc.id === 'custom-template') {
                  setShowMergeEditor(true);
                }
              }}
              className={`flex items-center gap-2 px-3 py-2 rounded-xl text-xs font-bold transition-all cursor-pointer whitespace-nowrap shrink-0 ${
                activeDoc === doc.id
                  ? 'bg-primary-container text-on-primary shadow-xs'
                  : 'bg-surface-container-low text-on-surface hover:bg-surface-container'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{doc.label}</span>
            </button>
          );
        })}
      </div>

      {/* Query-First Cohort Selector & Signatory Controls */}
      <div className="rounded-2xl bg-surface-container-lowest border border-outline-variant/25 p-4 space-y-4 text-xs no-print">
        <div className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-primary-container">
          <Filter className="w-3.5 h-3.5" />
          <span>Query Cohort &amp; Candidate Selection</span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3">
          <div>
            <label className="block font-semibold text-on-surface-variant mb-1">Academic Year</label>
            <select
              value={queryYear}
              onChange={(e) => {
                setQueryYear(e.target.value);
                setSelectedStudentId('');
              }}
              className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-mono font-semibold"
            >
              <option value="ALL">All Sessions</option>
              {yearOptions.map((yr) => (
                <option key={yr} value={yr}>{yr}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block font-semibold text-on-surface-variant mb-1">Class *</label>
            <select
              value={queryClass}
              onChange={(e) => {
                setQueryClass(e.target.value);
                setQuerySection('ALL');
                setSelectedStudentId('');
              }}
              className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-bold text-primary-container"
            >
              <option value="">-- Select Class --</option>
              {uniqueDocClasses.map((c) => (
                <option key={c.id} value={c.name}>{c.name}</option>
              ))}
            </select>
          </div>

          <div>
            <label className="block font-semibold text-on-surface-variant mb-1">Section</label>
            <select
              value={querySection}
              disabled={!queryClass}
              onChange={(e) => {
                setQuerySection(e.target.value);
                setSelectedStudentId('');
              }}
              className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-semibold disabled:opacity-50"
            >
              <option value="ALL">All Sections</option>
              {queriedSections.map((sec) => (
                <option key={sec} value={sec}>
                  {sec === 'Common' ? 'Combined' : `Section ${sec}`}
                </option>
              ))}
            </select>
          </div>

          {!isCohortDoc && (
            <div className="lg:col-span-2">
              <div className="flex items-center justify-between mb-1">
                <label className="font-semibold text-on-surface-variant">
                  Target Student ({cohortStudents.length} matched)
                </label>
                {queryClass && cohortStudents.length > 0 && (
                  <label className="inline-flex items-center gap-1.5 font-bold text-secondary cursor-pointer">
                    <input
                      type="checkbox"
                      checked={batchPrintSection}
                      onChange={(e) => setBatchPrintSection(e.target.checked)}
                    />
                    <Layers className="w-3.5 h-3.5" />
                    <span>Batch Print All ({cohortStudents.length})</span>
                  </label>
                )}
              </div>
              <select
                value={effectiveSelectedStudent?.id || ''}
                disabled={!queryClass || batchPrintSection || cohortStudents.length === 0}
                onChange={(e) => setSelectedStudentId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-bold disabled:opacity-50"
              >
                {!queryClass ? (
                  <option value="">Select Class first...</option>
                ) : cohortStudents.length === 0 ? (
                  <option value="">No students match query</option>
                ) : (
                  cohortStudents.map((s) => (
                    <option key={s.id} value={s.id}>
                      Roll #{s.rollNumber} - {s.fullName} ({s.sectionName} · {s.systemId})
                    </option>
                  ))
                )}
              </select>
            </div>
          )}

          {(activeDoc === 'admit-card' ||
            activeDoc === 'registration-card' ||
            activeDoc === 'seat-plan' ||
            activeDoc === 'attendance-sheet' ||
            activeDoc === 'testimonial' ||
            activeDoc === 'merit-award' ||
            activeDoc === 'custom-template') && (
            <div>
              <label className="block font-semibold text-on-surface-variant mb-1">Examination Context</label>
              <select
                value={selectedExamId}
                onChange={(e) => setSelectedExamId(e.target.value)}
                className="w-full px-3 py-2 rounded-xl bg-surface-container-low border border-outline-variant/30 font-semibold"
              >
                {exams.map((ex) => (
                  <option key={ex.id} value={ex.id}>{ex.term} ({ex.academicYear})</option>
                ))}
              </select>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 pt-2 border-t border-outline-variant/15">
          <div>
            <label className="block font-semibold text-on-surface-variant mb-1">Signatory Name Override</label>
            <input
              type="text"
              value={customSignatoryName}
              onChange={(e) => setCustomSignatoryName(e.target.value)}
              className="w-full px-3 py-1.5 rounded-xl bg-surface-container-low border border-outline-variant/30"
            />
          </div>
          <div>
            <label className="block font-semibold text-on-surface-variant mb-1">Signatory Designation</label>
            <input
              type="text"
              value={customSignatoryTitle}
              onChange={(e) => setCustomSignatoryTitle(e.target.value)}
              className="w-full px-3 py-1.5 rounded-xl bg-surface-container-low border border-outline-variant/30"
            />
          </div>
          {(activeDoc === 'seat-plan' || activeDoc === 'attendance-sheet') ? (
            <>
              <div>
                <label className="block font-semibold text-on-surface-variant mb-1">Exam Hall / Room</label>
                <input
                  type="text"
                  value={examHall}
                  onChange={(e) => setExamHall(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-xl bg-surface-container-low border border-outline-variant/30"
                />
              </div>
              <div>
                <label className="block font-semibold text-on-surface-variant mb-1">Exam Date</label>
                <input
                  type="date"
                  value={examDate}
                  onChange={(e) => setExamDate(e.target.value)}
                  className="w-full px-3 py-1.5 rounded-xl bg-surface-container-low border border-outline-variant/30"
                />
              </div>
            </>
          ) : activeDoc === 'transfer-certificate' ? (
            <div>
              <label className="block font-semibold text-on-surface-variant mb-1">Reason for Leaving</label>
              <input
                type="text"
                value={tcReason}
                onChange={(e) => setTcReason(e.target.value)}
                className="w-full px-3 py-1.5 rounded-xl bg-surface-container-low border border-outline-variant/30"
              />
            </div>
          ) : (
            <div>
              <label className="block font-semibold text-on-surface-variant mb-1">Custom Subtitle Tag</label>
              <input
                type="text"
                value={customHeaderTag}
                onChange={(e) => setCustomHeaderTag(e.target.value)}
                className="w-full px-3 py-1.5 rounded-xl bg-surface-container-low border border-outline-variant/30"
              />
            </div>
          )}
          <label className="flex items-center gap-2 self-end pb-1.5 cursor-pointer font-semibold">
            <input
              type="checkbox"
              checked={showWatermark}
              onChange={(e) => setShowWatermark(e.target.checked)}
            />
            <span>Institutional Crest Watermark</span>
          </label>
        </div>
      </div>

      {/* Collapsible Visual Letter & Custom Table Studio */}
      {isMailMergeDoc && showMergeEditor && (
        <div className="rounded-2xl bg-surface-container-lowest border border-secondary/35 p-5 space-y-4 text-xs no-print">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-outline-variant/20 pb-3">
            <div>
              <span className="text-[10px] font-bold uppercase tracking-wider text-secondary">
                Visual Letter Builder &amp; Custom N &times; M Table Composer
              </span>
              <h2 className="text-sm font-bold text-on-surface">
                Designing: {activeMergeTemplate.title}
                {activeMergeTemplate.activePresetName ? ` (${activeMergeTemplate.activePresetName})` : ''}
              </h2>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center rounded-lg border border-outline-variant/30 overflow-hidden text-[11px] font-semibold">
                <button
                  type="button"
                  onClick={() => setEditorSubTab('letter')}
                  className={`px-3 py-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
                    editorSubTab === 'letter' ? 'bg-secondary text-on-secondary' : 'bg-white'
                  }`}
                >
                  Letter &amp; Style
                </button>
                <button
                  type="button"
                  onClick={() => setEditorSubTab('tables')}
                  className={`px-3 py-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
                    editorSubTab === 'tables' ? 'bg-secondary text-on-secondary' : 'bg-white'
                  }`}
                >
                  N&times;M Tables ({(activeMergeTemplate.customTables || []).length})
                </button>
                <button
                  type="button"
                  onClick={() => setEditorSubTab('presets')}
                  className={`px-3 py-1.5 cursor-pointer whitespace-nowrap shrink-0 ${
                    editorSubTab === 'presets' ? 'bg-secondary text-on-secondary' : 'bg-white'
                  }`}
                >
                  Saved Presets ({savedDocPresets.length})
                </button>
              </div>
              <button
                type="button"
                onClick={handleResetMergeTemplate}
                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-surface-container hover:bg-surface-container-high font-semibold cursor-pointer whitespace-nowrap shrink-0"
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset</span>
              </button>
              <button
                type="button"
                onClick={handleSaveMergeTemplate}
                className="inline-flex items-center gap-1 px-4 py-1.5 rounded-xl bg-secondary text-on-secondary font-bold hover:bg-secondary/90 cursor-pointer whitespace-nowrap shrink-0"
              >
                <Save className="w-3.5 h-3.5" />
                <span>Save Template</span>
              </button>
            </div>
          </div>

          {/* SUB-TAB A: VISUAL LETTER & TYPOGRAPHY BUILDER */}
          {editorSubTab === 'letter' && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
              <div className="lg:col-span-8 space-y-3">
                {/* Header, Letterhead, Border & Font Controls */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label className="block font-semibold text-on-surface-variant mb-1">Document Heading</label>
                    <input
                      type="text"
                      value={activeMergeTemplate.title}
                      onChange={(e) => updateActiveMergeTemplate({ title: e.target.value })}
                      className="w-full px-3 py-1.5 rounded-lg bg-surface-container-low border border-outline-variant/30 font-semibold"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-on-surface-variant mb-1">Subtitle Banner</label>
                    <input
                      type="text"
                      value={activeMergeTemplate.subtitleTag || ''}
                      onChange={(e) => updateActiveMergeTemplate({ subtitleTag: e.target.value })}
                      className="w-full px-3 py-1.5 rounded-lg bg-surface-container-low border border-outline-variant/30"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-on-surface-variant mb-1">Letterhead Layout</label>
                    <select
                      value={activeMergeTemplate.letterheadStyle || 'classic-centered'}
                      onChange={(e) =>
                        updateActiveMergeTemplate({
                          letterheadStyle: e.target.value as MailMergeDocTemplate['letterheadStyle'],
                        })
                      }
                      className="w-full px-3 py-1.5 rounded-lg bg-surface-container-low border border-outline-variant/30 font-semibold"
                    >
                      <option value="classic-centered">Classic Centered Crest</option>
                      <option value="left-crest">Left-Crest Official</option>
                      <option value="minimal">Minimal Executive Bar</option>
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2.5">
                  <div>
                    <label className="block font-semibold text-on-surface-variant mb-1">Frame Style</label>
                    <select
                      value={activeMergeTemplate.borderStyle || 'classic-double'}
                      onChange={(e) =>
                        updateActiveMergeTemplate({
                          borderStyle: e.target.value as MailMergeDocTemplate['borderStyle'],
                        })
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg bg-surface-container-low border border-outline-variant/30 font-semibold"
                    >
                      <option value="classic-double">Classic Double Border</option>
                      <option value="official-seal">Official Board Seal Frame</option>
                      <option value="modern-clean">Modern Clean Hairline</option>
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold text-on-surface-variant mb-1">Font Family</label>
                    <select
                      value={activeMergeTemplate.fontFamily || 'serif'}
                      onChange={(e) =>
                        updateActiveMergeTemplate({
                          fontFamily: e.target.value as MarksheetFontId,
                        })
                      }
                      className="w-full px-2.5 py-1.5 rounded-lg bg-surface-container-low border border-outline-variant/30 font-semibold"
                    >
                      {MARKSHEET_FONT_OPTIONS.map((f) => (
                        <option key={f.id} value={f.id}>
                          {f.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label className="block font-semibold text-on-surface-variant mb-1">
                      Base Size ({activeMergeTemplate.fontSizePx || 15}px)
                    </label>
                    <input
                      type="range"
                      min={11}
                      max={19}
                      step={1}
                      value={activeMergeTemplate.fontSizePx || 15}
                      onChange={(e) =>
                        updateActiveMergeTemplate({ fontSizePx: Number(e.target.value) })
                      }
                      className="w-full accent-secondary cursor-pointer mt-1.5"
                    />
                  </div>
                  <div>
                    <label className="block font-semibold text-on-surface-variant mb-1">Accent Color</label>
                    <div className="flex items-center gap-2">
                      <input
                        type="color"
                        value={activeMergeTemplate.accentColor || '#1e3a5f'}
                        onChange={(e) =>
                          updateActiveMergeTemplate({ accentColor: e.target.value })
                        }
                        className="w-9 h-8 rounded border border-outline-variant/30 cursor-pointer"
                      />
                      <label className="inline-flex items-center gap-1 font-semibold cursor-pointer">
                        <input
                          type="checkbox"
                          checked={Boolean(activeMergeTemplate.showSeal)}
                          onChange={(e) =>
                            updateActiveMergeTemplate({ showSeal: e.target.checked })
                          }
                        />
                        <Stamp className="w-3.5 h-3.5 text-secondary" />
                        <span>Seal</span>
                      </label>
                    </div>
                  </div>
                </div>

                {activeMergeTemplate.showSeal && (
                  <div>
                    <label className="block font-semibold text-on-surface-variant mb-1">Official Seal Stamp Text</label>
                    <input
                      type="text"
                      value={activeMergeTemplate.sealText || 'OFFICIAL SEAL'}
                      onChange={(e) => updateActiveMergeTemplate({ sealText: e.target.value })}
                      className="w-full px-3 py-1.5 rounded-lg bg-surface-container-low border border-outline-variant/30 font-mono"
                    />
                  </div>
                )}

                {/* Visual Paragraph Blocks Builder */}
                <div className="space-y-2.5 pt-2 border-t border-outline-variant/20">
                  <div className="flex items-center justify-between">
                    <label className="font-bold text-on-surface">
                      Letter Body Paragraphs ({activeLetterBlocks.length})
                    </label>
                    <button
                      type="button"
                      onClick={handleAddBlock}
                      className="px-2.5 py-1 rounded-lg bg-secondary text-on-secondary font-bold inline-flex items-center gap-1 cursor-pointer text-[11px]"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Paragraph</span>
                    </button>
                  </div>

                  <div className="space-y-2.5">
                    {activeLetterBlocks.map((blk, idx) => (
                      <div
                        key={blk.id}
                        className={`p-2.5 rounded-xl border space-y-2 ${
                          focusedBlockId === blk.id
                            ? 'bg-amber-50/40 border-secondary'
                            : 'bg-surface-container-low/60 border-outline-variant/30'
                        }`}
                      >
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <span className="font-bold text-[10px] uppercase text-on-surface-variant">
                            Paragraph #{idx + 1}
                          </span>
                          <div className="flex flex-wrap items-center gap-1">
                            {/* Formatting toolbar */}
                            {(
                              [
                                { val: 'left', Icon: AlignLeft },
                                { val: 'center', Icon: AlignCenter },
                                { val: 'right', Icon: AlignRight },
                                { val: 'justify', Icon: AlignJustify },
                              ] as const
                            ).map(({ val, Icon }) => (
                              <button
                                key={val}
                                type="button"
                                onClick={() => handleUpdateBlock(blk.id, { align: val })}
                                className={`p-1 rounded border cursor-pointer ${
                                  (blk.align || 'justify') === val
                                    ? 'bg-secondary text-on-secondary border-secondary'
                                    : 'bg-white border-outline-variant/30'
                                }`}
                                title={`Align ${val}`}
                              >
                                <Icon className="w-3 h-3" />
                              </button>
                            ))}
                            <button
                              type="button"
                              onClick={() => handleUpdateBlock(blk.id, { bold: !blk.bold })}
                              className={`p-1 rounded border cursor-pointer ${
                                blk.bold
                                  ? 'bg-secondary text-on-secondary border-secondary'
                                  : 'bg-white border-outline-variant/30'
                              }`}
                              title="Bold"
                            >
                              <Bold className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() => handleUpdateBlock(blk.id, { italic: !blk.italic })}
                              className={`p-1 rounded border cursor-pointer ${
                                blk.italic
                                  ? 'bg-secondary text-on-secondary border-secondary'
                                  : 'bg-white border-outline-variant/30'
                              }`}
                              title="Italic"
                            >
                              <Italic className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleUpdateBlock(blk.id, { underline: !blk.underline })
                              }
                              className={`p-1 rounded border cursor-pointer ${
                                blk.underline
                                  ? 'bg-secondary text-on-secondary border-secondary'
                                  : 'bg-white border-outline-variant/30'
                              }`}
                              title="Underline"
                            >
                              <Underline className="w-3 h-3" />
                            </button>
                            <select
                              value={blk.fontSizePx || activeMergeTemplate.fontSizePx || 15}
                              onChange={(e) =>
                                handleUpdateBlock(blk.id, { fontSizePx: Number(e.target.value) })
                              }
                              className="px-1.5 py-0.5 rounded bg-white border border-outline-variant/30 font-mono text-[10px]"
                            >
                              {[12, 13, 14, 15, 16, 18, 20].map((sz) => (
                                <option key={sz} value={sz}>
                                  {sz}px
                                </option>
                              ))}
                            </select>
                            <button
                              type="button"
                              disabled={idx === 0}
                              onClick={() => handleMoveBlock(idx, -1)}
                              className="p-1 rounded bg-white border border-outline-variant/30 disabled:opacity-35 cursor-pointer"
                            >
                              <ArrowUp className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              disabled={idx === activeLetterBlocks.length - 1}
                              onClick={() => handleMoveBlock(idx, 1)}
                              className="p-1 rounded bg-white border border-outline-variant/30 disabled:opacity-35 cursor-pointer"
                            >
                              <ArrowDown className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              disabled={activeLetterBlocks.length <= 1}
                              onClick={() => handleDeleteBlock(blk.id)}
                              className="p-1 rounded text-error hover:bg-error-container/20 disabled:opacity-35 cursor-pointer"
                            >
                              <Trash2 className="w-3 h-3" />
                            </button>
                          </div>
                        </div>
                        <textarea
                          rows={2}
                          value={blk.text}
                          onFocus={() => setFocusedBlockId(blk.id)}
                          onChange={(e) => handleUpdateBlock(blk.id, { text: e.target.value })}
                          className="w-full p-2.5 rounded-lg bg-white border border-outline-variant/30 font-mono text-[11px] leading-relaxed"
                        />
                      </div>
                    ))}
                  </div>
                </div>

                <div>
                  <label className="block font-semibold text-on-surface-variant mb-1">Footer Attestation Note</label>
                  <input
                    type="text"
                    value={activeMergeTemplate.footerNote || ''}
                    onChange={(e) => updateActiveMergeTemplate({ footerNote: e.target.value })}
                    className="w-full px-3 py-1.5 rounded-lg bg-surface-container-low border border-outline-variant/30"
                  />
                </div>
              </div>

              {/* Token Palette Sidebar */}
              <div className="lg:col-span-4 rounded-xl bg-surface-container-low/70 border border-outline-variant/25 p-3.5 space-y-2.5 max-h-[520px] overflow-y-auto">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-bold text-on-surface">Click Token to Insert</span>
                  <div className="flex items-center rounded-lg border border-outline-variant/30 overflow-hidden text-[10px] font-mono">
                    <button
                      type="button"
                      onClick={() => setTokenSyntax('mustache')}
                      className={`px-2 py-0.5 cursor-pointer ${
                        tokenSyntax === 'mustache' ? 'bg-secondary text-on-secondary font-bold' : 'bg-white'
                      }`}
                    >
                      {'{{token}}'}
                    </button>
                    <button
                      type="button"
                      onClick={() => setTokenSyntax('hash')}
                      className={`px-2 py-0.5 cursor-pointer ${
                        tokenSyntax === 'hash' ? 'bg-secondary text-on-secondary font-bold' : 'bg-white'
                      }`}
                    >
                      #token
                    </button>
                  </div>
                </div>

                {(['Student', 'Exam & Tabulation', 'Institution'] as const).map((grp) => (
                  <div key={grp} className="space-y-1">
                    <div className="text-[10px] font-bold uppercase text-on-surface-variant">{grp}</div>
                    <div className="flex flex-wrap gap-1.5">
                      {MAIL_MERGE_TOKENS.filter((t) => t.group === grp).map((tok) => {
                        const insertedText = tokenSyntax === 'mustache' ? tok.token : tok.hashAlias;
                        return (
                          <button
                            key={tok.token}
                            type="button"
                            onClick={() => handleInsertToken(insertedText)}
                            className="px-2 py-1 rounded bg-white border border-outline-variant/30 hover:border-secondary text-[10px] font-mono text-secondary cursor-pointer"
                            title={`Insert ${tok.label} (e.g. ${tok.sample})`}
                          >
                            {insertedText}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* SUB-TAB B: INLINE CUSTOM N x M TABLE COMPOSER */}
          {editorSubTab === 'tables' && (
            <CustomTableComposer
              tables={activeMergeTemplate.customTables || []}
              placementOptions={[
                { value: 'before-body', label: 'Before Letter Body' },
                { value: 'after-body', label: 'After Letter Body' },
              ]}
              defaultPlacement="after-body"
              onChange={(nextTables) =>
                updateActiveMergeTemplate({ customTables: nextTables })
              }
            />
          )}

          {/* SUB-TAB C: REUSABLE NAMED DOCUMENT PRESETS */}
          {editorSubTab === 'presets' && (
            <div className="space-y-3">
              <div className="p-3.5 rounded-xl bg-surface-container-low/80 border border-outline-variant/25 space-y-2.5">
                <div className="font-bold text-on-surface flex items-center gap-1.5">
                  <BookmarkCheck className="w-4 h-4 text-secondary" />
                  <span>Save Current Document Design as Reusable Named Preset</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  <input
                    type="text"
                    value={docPresetNameInput}
                    onChange={(e) => setDocPresetNameInput(e.target.value)}
                    placeholder="Preset Name (e.g. Official Board Testimonial v2)"
                    className="flex-1 min-w-[220px] px-3 py-1.5 rounded-lg bg-white border border-outline-variant/30"
                  />
                  <button
                    type="button"
                    onClick={handleSaveAsDocPreset}
                    className="px-4 py-1.5 rounded-lg bg-secondary text-on-secondary font-bold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Save className="w-3.5 h-3.5" />
                    <span>Save Document Preset</span>
                  </button>
                </div>
              </div>

              {savedDocPresets.length === 0 ? (
                <div className="p-4 rounded-xl border border-dashed border-outline-variant/40 text-center text-on-surface-variant text-[11px]">
                  No reusable document presets saved yet. Design a custom certificate or clearance table and save it above to reuse across certificates.
                </div>
              ) : (
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
                  {savedDocPresets.map((preset) => (
                    <div
                      key={preset.id}
                      className="p-3 rounded-xl bg-surface-container-low border border-outline-variant/30 flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <div className="font-bold text-on-surface truncate">{preset.name}</div>
                        <div className="text-[10px] font-mono text-on-surface-variant">
                          {preset.docType} &bull; {(preset.template.customTables || []).length} table(s)
                        </div>
                      </div>
                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleApplyDocPreset(preset)}
                          className="px-2.5 py-1 rounded bg-secondary text-on-secondary font-bold text-[10px] cursor-pointer"
                        >
                          Apply
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteDocPreset(preset.id)}
                          className="p-1 text-error hover:bg-error-container/20 rounded cursor-pointer"
                          title="Delete Preset"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* QUERY-FIRST EMPTY PROMPT */}
      {!queryClass ? (
        <div className="rounded-2xl bg-surface-container-lowest border border-dashed border-outline-variant/50 p-10 text-center space-y-2 no-print">
          <Filter className="w-8 h-8 text-primary-container mx-auto opacity-80" />
          <h2 className="text-base font-bold text-on-surface">Query Class &amp; Section to Render Documents</h2>
          <p className="text-xs text-on-surface-variant max-w-lg mx-auto">
            Select an Academic Year and Class above to hydrate documents dynamically from Student Directory and Saved Tabulation records without loading the entire school roster at once.
          </p>
        </div>
      ) : targetRenderStudents.length === 0 ? (
        <div className="rounded-2xl bg-amber-50 border border-amber-200 p-8 text-center text-xs font-semibold text-amber-950 no-print">
          No active students matched {queryClass} {querySection !== 'ALL' ? `Section ${querySection}` : ''} ({queryYear}).
        </div>
      ) : (
        <div className="flex flex-col items-center gap-8 print:block print:space-y-0">
          {/* COHORT DOCUMENTS: SEAT PLAN & ATTENDANCE REGISTER */}
          {activeDoc === 'seat-plan' && (
            <div className="a4-page-container w-full max-w-[800px] bg-white p-6 sm:p-10 print:p-[8mm] shadow-xl rounded-2xl border border-outline-variant/30 space-y-4 text-on-surface">
              <div className="text-center pb-2 border-b border-primary/20">
                <h2 className="font-bold text-sm text-primary uppercase">
                  {cmsConfig.schoolName} — Examination Seat Plan ({queryClass}
                  {querySection !== 'ALL' ? ` · Sec ${querySection}` : ''})
                </h2>
                <p className="text-xs text-on-surface-variant font-mono">
                  {currentExam?.title} &bull; Hall: {examHall} &bull; Date: {examDate}
                </p>
              </div>
              <div className="grid grid-cols-2 gap-4">
                {targetRenderStudents.map((stu) => (
                  <div key={stu.id} className="border-2 border-dashed border-primary/40 rounded-xl p-4 flex items-center justify-between bg-surface-container-low/30">
                    <div className="space-y-1">
                      <span className="text-[10px] font-bold uppercase text-primary-container block">{cmsConfig.schoolName}</span>
                      <span className="font-bold text-sm block">{stu.fullName}</span>
                      <div className="text-[11px] font-mono text-on-surface-variant">
                        {stu.systemId} &middot; {stu.className} ({stu.sectionName})
                      </div>
                    </div>
                    <div className="w-16 h-12 rounded-xl bg-primary-container text-on-primary flex items-center justify-center font-bold text-xl font-mono">
                      #{stu.rollNumber}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {activeDoc === 'attendance-sheet' && (
            <div className="a4-page-container w-full max-w-[800px] bg-white p-6 sm:p-10 shadow-xl rounded-2xl border border-outline-variant/30 space-y-4 text-on-surface">
              <div className="text-center pb-3 border-b-2 border-primary/30">
                <h2 className="font-bold text-base text-primary uppercase">{cmsConfig.schoolName}</h2>
                <p className="text-xs font-semibold uppercase">
                  Examination Attendance Register ({queryClass}
                  {querySection !== 'ALL' ? ` · Sec ${querySection}` : ''})
                </p>
                <div className="text-[11px] font-mono text-on-surface-variant mt-1">
                  {currentExam?.term} &middot; Hall: {examHall} &middot; Date: {examDate}
                </div>
              </div>
              <table className="w-full text-left border-collapse border border-outline-variant/40 text-xs">
                <thead>
                  <tr className="bg-surface-container text-center">
                    <th className="py-2 px-2 border border-outline-variant/40">Roll</th>
                    <th className="py-2 px-2 border border-outline-variant/40 text-left">System ID</th>
                    <th className="py-2 px-3 border border-outline-variant/40 text-left">Candidate Name</th>
                    <th className="py-2 px-3 border border-outline-variant/40">Signature</th>
                    <th className="py-2 px-2 border border-outline-variant/40">Script Serial</th>
                  </tr>
                </thead>
                <tbody className="font-mono">
                  {targetRenderStudents.map((stu) => (
                    <tr key={stu.id} className="text-center">
                      <td className="py-2 px-2 border border-outline-variant/30 font-bold">#{stu.rollNumber}</td>
                      <td className="py-2 px-2 border border-outline-variant/30 text-left">{stu.systemId}</td>
                      <td className="py-2 px-3 border border-outline-variant/30 text-left font-sans font-medium">{stu.fullName}</td>
                      <td className="py-2 px-3 border border-outline-variant/30">____________</td>
                      <td className="py-2 px-2 border border-outline-variant/30">[ &nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp;&nbsp; ]</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {/* INDIVIDUAL OR BATCH-SECTION RENDERED DOCUMENTS */}
          {!isCohortDoc &&
            targetRenderStudents.map((stu) => {
              const compiledResult = rankedResultMap.get(stu.id) || null;
              const mergeCtx = buildMailMergeContext({
                cmsConfig,
                student: stu,
                exam: currentExam,
                result: compiledResult,
                marksheetMeta: currentExam?.studentMarksheetMeta?.[stu.id],
                activeYear,
                signatoryNameOverride: customSignatoryName,
                signatoryTitleOverride: customSignatoryTitle,
              });
              const qrUrl = qrMap[stu.id];

              if (activeDoc === 'student-id-card') {
                return (
                  <div
                    key={stu.id}
                    className="a4-page-container w-full max-w-[800px] bg-white p-8 shadow-xl rounded-2xl border border-outline-variant/30 flex flex-col sm:flex-row items-center justify-center gap-8 text-on-surface"
                  >
                    <div className="w-[310px] rounded-2xl border-2 border-primary-container overflow-hidden shadow-md bg-white flex flex-col justify-between">
                      <div className="bg-primary-container text-on-primary p-4 text-center space-y-1">
                        {cmsConfig.crestUrl && (
                          <img
                            src={cmsConfig.crestUrl}
                            alt={cmsConfig.schoolName}
                            className="h-9 w-auto mx-auto bg-white rounded-full p-0.5 object-contain"
                            referrerPolicy="no-referrer"
                          />
                        )}
                        <h2 className="font-bold text-sm tracking-tight">{cmsConfig.schoolName}</h2>
                        <p className="text-[10px] opacity-90">{cmsConfig.eiin} &middot; {cmsConfig.boardCode}</p>
                      </div>
                      <div className="p-5 text-center space-y-3">
                        {stu.avatarUrl ? (
                          <img
                            src={stu.avatarUrl}
                            alt={stu.fullName}
                            className="w-24 h-24 rounded-2xl object-cover mx-auto border-2 border-primary-container/30"
                            referrerPolicy="no-referrer"
                          />
                        ) : (
                          <div className="w-24 h-24 rounded-2xl bg-primary-fixed/50 text-primary-container font-bold text-xl flex items-center justify-center mx-auto border-2 border-primary-container/30">
                            {stu.fullName.slice(0, 2).toUpperCase()}
                          </div>
                        )}
                        <div>
                          <h3 className="font-bold text-base text-on-surface">{stu.fullName}</h3>
                          <p className="text-xs font-mono font-bold text-primary-container">{stu.systemId}</p>
                        </div>
                        <div className="text-left text-xs bg-surface-container-low p-3 rounded-xl space-y-1 font-mono">
                          <div className="flex justify-between"><span>Class:</span><strong>{stu.className} ({stu.sectionName})</strong></div>
                          <div className="flex justify-between"><span>Roll No:</span><strong>#{stu.rollNumber}</strong></div>
                          <div className="flex justify-between"><span>Group:</span><strong>{stu.group}</strong></div>
                          <div className="flex justify-between"><span>Shift:</span><strong>{stu.shift}</strong></div>
                        </div>
                      </div>
                      <div className="px-4 py-2.5 bg-surface-container-low border-t border-outline-variant/20 flex items-center justify-between text-[10px]">
                        <span className="font-mono">Session: {stu.batchCycle || activeYear}</span>
                        <div className="text-right">
                          <div className="font-serif italic">{customSignatoryName}</div>
                          <div className="font-bold">{customSignatoryTitle}</div>
                        </div>
                      </div>
                    </div>

                    <div className="w-[310px] h-[440px] rounded-2xl border-2 border-outline-variant/40 overflow-hidden shadow-md bg-surface-container-lowest p-6 flex flex-col justify-between text-xs">
                      <div className="space-y-3">
                        <div className="text-center border-b border-outline-variant/20 pb-3">
                          <h3 className="font-bold text-sm text-primary uppercase">Identity Card Guidelines</h3>
                          <p className="text-[10px] text-on-surface-variant">{customHeaderTag}</p>
                        </div>
                        <div className="space-y-2 text-[11px]">
                          <div><strong className="block text-on-surface-variant">Father&apos;s Name:</strong> {stu.fatherName}</div>
                          <div><strong className="block text-on-surface-variant">Mother&apos;s Name:</strong> {stu.motherName}</div>
                          <div><strong className="block text-on-surface-variant">Guardian Contact:</strong> <span className="font-mono">{stu.phone}</span></div>
                          <div><strong className="block text-on-surface-variant">Address:</strong> {stu.address}</div>
                        </div>
                      </div>
                      <div className="flex items-center gap-3">
                        {qrUrl && <img src={qrUrl} alt="QR" className="w-12 h-12 border border-outline-variant/30 rounded" />}
                        <div className="p-2.5 rounded-xl bg-surface-container-low text-[10px] text-on-surface-variant leading-relaxed">
                          Property of {cmsConfig.schoolName}. If found, contact {cmsConfig.phone}.
                        </div>
                      </div>
                    </div>
                  </div>
                );
              }

              if (activeDoc === 'admit-card') {
                const routineRows = getRoutineRowsForStudent(stu);
                return (
                  <div
                    key={stu.id}
                    className="a4-page-container w-full max-w-[800px] bg-white p-6 sm:p-10 shadow-xl rounded-2xl border border-outline-variant/30 space-y-6 text-on-surface relative"
                  >
                    <div className="border-2 border-primary/40 rounded-2xl p-5 space-y-4 relative">
                      <div className="flex items-start justify-between border-b border-primary/20 pb-3">
                        <div className="flex items-center gap-3">
                          {cmsConfig.crestUrl && (
                            <img src={cmsConfig.crestUrl} alt="Crest" className="h-10 w-auto object-contain" referrerPolicy="no-referrer" />
                          )}
                          <div>
                            <h2 className="font-bold text-sm text-primary tracking-tight">{cmsConfig.schoolName.toUpperCase()}</h2>
                            <p className="text-[10px] text-on-surface-variant font-mono">
                              {cmsConfig.address} &bull; {cmsConfig.eiin} &bull; {cmsConfig.boardCode}
                            </p>
                            <span className="block mt-1 text-[11px] font-bold uppercase text-primary-container">
                              Official Examination Admit Card ({currentExam?.term})
                            </span>
                          </div>
                        </div>
                        {stu.avatarUrl ? (
                          <img src={stu.avatarUrl} alt={stu.fullName} className="w-14 h-14 rounded-xl object-cover border border-outline-variant/40" referrerPolicy="no-referrer" />
                        ) : (
                          <div className="w-14 h-14 rounded-xl bg-primary-fixed/50 text-primary-container font-bold text-sm flex items-center justify-center border border-outline-variant/40">
                            {stu.fullName.slice(0, 2).toUpperCase()}
                          </div>
                        )}
                      </div>

                      <div className="grid grid-cols-3 gap-2 text-xs bg-surface-container-low/60 p-3 rounded-xl font-mono">
                        <div><span className="text-[10px] text-on-surface-variant block font-sans">Name:</span><strong>{stu.fullName}</strong></div>
                        <div><span className="text-[10px] text-on-surface-variant block font-sans">Roll:</span><strong className="text-primary-container">#{stu.rollNumber}</strong></div>
                        <div><span className="text-[10px] text-on-surface-variant block font-sans">Board Reg:</span><strong>{stu.registrationNumber}</strong></div>
                        <div><span className="text-[10px] text-on-surface-variant block font-sans">Class &amp; Sec:</span><strong>{stu.className} ({stu.sectionName})</strong></div>
                        <div><span className="text-[10px] text-on-surface-variant block font-sans">Group &amp; Shift:</span><strong>{stu.group} ({stu.shift})</strong></div>
                        <div><span className="text-[10px] text-on-surface-variant block font-sans">System ID:</span><strong>{stu.systemId}</strong></div>
                      </div>

                      {routineRows.length === 0 ? (
                        <div className="p-4 rounded-xl bg-surface-container-low text-xs text-center text-on-surface-variant">
                          No scheduled exam routine rows assigned yet for {stu.className}.
                        </div>
                      ) : (
                        <table className="w-full text-left border-collapse border border-outline-variant/30 text-[10px]">
                          <thead>
                            <tr className="bg-surface-container text-on-surface font-semibold text-center">
                              <th className="py-1.5 px-2 text-left border border-outline-variant/30">Subject</th>
                              <th className="py-1.5 px-2 border border-outline-variant/30">Date</th>
                              <th className="py-1.5 px-2 border border-outline-variant/30">Time</th>
                              <th className="py-1.5 px-2 border border-outline-variant/30">Room</th>
                              <th className="py-1.5 px-2 border border-outline-variant/30">Invigilator</th>
                            </tr>
                          </thead>
                          <tbody className="font-mono">
                            {routineRows.map((slot) => (
                              <tr key={slot.id}>
                                <td className="py-1.5 px-2 border border-outline-variant/30 font-sans font-semibold">{slot.subjectName}</td>
                                <td className="py-1.5 px-2 border border-outline-variant/30 text-center">{slot.date}</td>
                                <td className="py-1.5 px-2 border border-outline-variant/30 text-center">{slot.time}</td>
                                <td className="py-1.5 px-2 border border-outline-variant/30 text-center">{slot.room || '—'}</td>
                                <td className="py-1.5 px-2 border border-outline-variant/30 text-center">_______</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      )}

                      <div className="flex items-end justify-between pt-4 text-xs">
                        <div className="text-center">
                          <div className="w-28 border-b border-black mb-1" />
                          <span className="text-[10px] text-on-surface-variant">Candidate Signature</span>
                        </div>
                        {qrUrl && <img src={qrUrl} alt="QR" className="w-11 h-11 border border-outline-variant/30 rounded" />}
                        <div className="text-center">
                          <div className="w-32 border-b border-black mb-1 font-serif italic text-xs">{customSignatoryName}</div>
                          <span className="text-[10px] font-bold">{customSignatoryTitle}</span>
                        </div>
                      </div>
                    </div>
                  </div>
                );
              }

              // MAIL-MERGE DOCUMENTS (Registration Card, TC, Character Certificate, Testimonial, Merit Award, Custom Certificate)
              const tpl = activeMergeTemplate;
              const accent = tpl.accentColor || '#1e3a5f';
              const docFontCss = resolveMarksheetFontCss(tpl.fontFamily, 'serif');
              const letterHead = tpl.letterheadStyle || 'classic-centered';
              const customTablesBefore = (tpl.customTables || []).filter(
                (tb) => tb.placement === 'before-body'
              );
              const customTablesAfter = (tpl.customTables || []).filter(
                (tb) => tb.placement !== 'before-body'
              );
              const renderParagraphBlocks = getResolvedLetterBlocks(tpl);

              const borderClass =
                tpl.borderStyle === 'modern-clean'
                  ? 'border border-outline-variant/50 rounded-2xl'
                  : tpl.borderStyle === 'official-seal'
                  ? 'border-8 border-double rounded-2xl'
                  : 'border-4 border-double rounded-2xl';

              return (
                <div
                  key={stu.id}
                  style={{ fontFamily: docFontCss }}
                  className="a4-page-container w-full max-w-[800px] bg-white p-4 sm:p-6 print:p-[8mm] shadow-xl rounded-2xl border border-outline-variant/25 text-on-surface relative overflow-hidden print:break-after-page print:last:break-after-auto"
                >
                  <div
                    style={{ borderColor: accent }}
                    className={`${borderClass} p-6 sm:p-10 print:p-8 space-y-5 relative bg-white overflow-hidden`}
                  >
                    {showWatermark && tpl.showWatermark !== false && cmsConfig.crestUrl && (
                      <div
                        className="absolute inset-0 pointer-events-none opacity-5 bg-center bg-no-repeat bg-contain"
                        style={{ backgroundImage: `url(${cmsConfig.crestUrl})` }}
                      />
                    )}

                    {/* Dynamic Letterhead Styles */}
                    {letterHead === 'left-crest' ? (
                      <div
                        className="flex items-center justify-between gap-4 pb-4 border-b-2 relative"
                        style={{ borderColor: accent }}
                      >
                        <div className="flex items-center gap-3.5">
                          {cmsConfig.crestUrl && (
                            <img src={cmsConfig.crestUrl} alt="Crest" className="h-14 w-auto object-contain shrink-0" referrerPolicy="no-referrer" />
                          )}
                          <div>
                            <h1 className="text-xl font-bold tracking-tight uppercase" style={{ color: accent }}>
                              {cmsConfig.schoolName}
                            </h1>
                            <p className="text-xs text-on-surface-variant font-mono">
                              {cmsConfig.address} &bull; EIIN: {cmsConfig.eiin}
                            </p>
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-sm font-bold uppercase tracking-wider" style={{ color: accent }}>
                            {resolveMailMergeText(tpl.title, mergeCtx)}
                          </div>
                          {(tpl.subtitleTag || customHeaderTag) && (
                            <div className="text-[11px] font-mono text-on-surface-variant">
                              {resolveMailMergeText(tpl.subtitleTag || customHeaderTag, mergeCtx)}
                            </div>
                          )}
                        </div>
                      </div>
                    ) : letterHead === 'minimal' ? (
                      <div className="pb-3 border-b relative" style={{ borderColor: accent }}>
                        <div className="flex items-baseline justify-between gap-2">
                          <h1 className="text-lg font-bold uppercase" style={{ color: accent }}>
                            {cmsConfig.schoolName}
                          </h1>
                          <span className="text-[11px] font-mono text-on-surface-variant">
                            EIIN: {cmsConfig.eiin} &bull; {cmsConfig.boardCode}
                          </span>
                        </div>
                        <div className="mt-2 text-base font-bold uppercase tracking-wider text-center" style={{ color: accent }}>
                          {resolveMailMergeText(tpl.title, mergeCtx)}
                        </div>
                      </div>
                    ) : (
                      <div
                        className="flex flex-col items-center text-center pb-4 border-b-2 relative"
                        style={{ borderColor: accent }}
                      >
                        {cmsConfig.crestUrl && (
                          <img src={cmsConfig.crestUrl} alt="Crest" className="h-14 w-auto object-contain mb-2" referrerPolicy="no-referrer" />
                        )}
                        <h1 className="text-2xl font-bold tracking-tight uppercase" style={{ color: accent }}>
                          {cmsConfig.schoolName}
                        </h1>
                        <p className="text-xs text-on-surface-variant font-mono">
                          {cmsConfig.address} &bull; EIIN: {cmsConfig.eiin} &bull; {cmsConfig.boardCode}
                        </p>
                        <div className="mt-3 text-sm font-bold uppercase tracking-widest" style={{ color: accent }}>
                          {resolveMailMergeText(tpl.title, mergeCtx)}
                        </div>
                        {(tpl.subtitleTag || customHeaderTag) && (
                          <div className="text-[11px] font-mono text-on-surface-variant mt-0.5">
                            {resolveMailMergeText(tpl.subtitleTag || customHeaderTag, mergeCtx)}
                          </div>
                        )}
                      </div>
                    )}

                    <div className="flex justify-between items-center text-xs font-mono text-on-surface-variant relative">
                      <span>Ref: <strong>{activeDoc.toUpperCase().slice(0, 4)}-{activeYear}/{stu.systemId}</strong></span>
                      <span>Date: <strong>{new Date().toLocaleDateString()}</strong></span>
                    </div>

                    {activeDoc === 'registration-card' && (
                      <div className="flex items-start justify-between gap-4 p-4 rounded-xl bg-surface-container-low/70 border border-outline-variant/25 text-xs relative">
                        <div className="grid grid-cols-2 gap-x-6 gap-y-2 font-mono flex-1">
                          <div><span className="font-sans text-[10px] text-on-surface-variant block">Candidate Name</span><strong className="font-sans text-sm">{stu.fullName}</strong></div>
                          <div><span className="font-sans text-[10px] text-on-surface-variant block">Board Reg No.</span><strong className="text-primary-container">{stu.registrationNumber || 'Pending'}</strong></div>
                          <div><span className="font-sans text-[10px] text-on-surface-variant block">Class &amp; Roll</span><strong>{stu.className} (#{stu.rollNumber})</strong></div>
                          <div><span className="font-sans text-[10px] text-on-surface-variant block">Group &amp; Section</span><strong>{stu.group} &middot; {stu.sectionName}</strong></div>
                          <div><span className="font-sans text-[10px] text-on-surface-variant block">Father&apos;s Name</span><span className="font-sans font-semibold">{stu.fatherName}</span></div>
                          <div><span className="font-sans text-[10px] text-on-surface-variant block">Mother&apos;s Name</span><span className="font-sans font-semibold">{stu.motherName}</span></div>
                        </div>
                        {stu.avatarUrl && (
                          <img src={stu.avatarUrl} alt={stu.fullName} className="w-16 h-20 rounded-lg object-cover border border-outline-variant/40 shrink-0" referrerPolicy="no-referrer" />
                        )}
                      </div>
                    )}

                    {/* Custom N x M Tables placed BEFORE letter body */}
                    {customTablesBefore.length > 0 && (
                      <CustomTableBlockRenderer
                        blocks={customTablesBefore}
                        placement="before-body"
                        mergeContext={mergeCtx}
                        accentColor={accent}
                      />
                    )}

                    {/* Visual Letter Paragraph Blocks */}
                    <div className="leading-relaxed space-y-3.5 pt-1 relative">
                      {renderParagraphBlocks.map((para) => (
                        <p
                          key={para.id}
                          style={{
                            textAlign: para.align || 'justify',
                            fontSize: `${para.fontSizePx || tpl.fontSizePx || 15}px`,
                          }}
                          className={`${para.bold ? 'font-bold' : ''} ${
                            para.italic ? 'italic' : ''
                          } ${para.underline ? 'underline' : ''}`}
                        >
                          {resolveMailMergeText(para.text, mergeCtx)}
                        </p>
                      ))}
                      {activeDoc === 'transfer-certificate' && tcReason.trim() && (
                        <p style={{ fontSize: `${tpl.fontSizePx || 15}px` }}>
                          Reason for leaving: <strong className="italic">{tcReason}</strong>.
                        </p>
                      )}
                    </div>

                    {/* Custom N x M Tables placed AFTER letter body */}
                    {customTablesAfter.length > 0 && (
                      <CustomTableBlockRenderer
                        blocks={customTablesAfter.map((tb) => ({
                          ...tb,
                          placement: 'after-body' as const,
                        }))}
                        placement="after-body"
                        mergeContext={mergeCtx}
                        accentColor={accent}
                      />
                    )}

                    <div className="pt-10 flex items-end justify-between text-xs relative">
                      <div className="flex items-center gap-3">
                        {tpl.showQrCode !== false && qrUrl && (
                          <img src={qrUrl} alt="Verify QR" className="w-14 h-14 border border-outline-variant/30 rounded p-0.5 bg-white" />
                        )}
                        <div className="space-y-0.5">
                          <div className="text-[10px] font-mono text-on-surface-variant">
                            {resolveMailMergeText(tpl.footerNote || '', mergeCtx)}
                          </div>
                          <div className="text-[10px] font-mono text-on-surface-variant">
                            Sys ID: {stu.systemId}
                          </div>
                        </div>
                      </div>

                      {tpl.showSeal && (
                        <div
                          className="w-20 h-20 rounded-full border-2 border-dashed flex items-center justify-center text-center p-2 rotate-[-10deg] text-[9px] font-bold uppercase tracking-wider opacity-85"
                          style={{ borderColor: accent, color: accent }}
                        >
                          {tpl.sealText || 'OFFICIAL SEAL'}
                        </div>
                      )}

                      <div className="text-center shrink-0">
                        <div className="w-40 border-b border-black mb-1 font-serif italic text-base">{customSignatoryName}</div>
                        <span className="font-bold text-sm text-on-surface block">{customSignatoryName}</span>
                        <span className="text-[11px] text-on-surface-variant">{customSignatoryTitle}</span>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
        </div>
      )}
    </div>
  );
}
