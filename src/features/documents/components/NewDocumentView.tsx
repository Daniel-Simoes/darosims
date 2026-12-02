import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type Dispatch,
  type FormEvent,
  type ReactNode,
  type SetStateAction,
} from 'react';
import { api, type CreateDocumentPayload, type DocumentRecord } from '../../../lib/api';
import { generateDocumentCode } from '../../../lib/documentCode';
import {
  DOCUMENT_UPLOAD_ACCEPT,
  fileFormatFromUpload,
  formatFileSize,
  verifyDocumentFile,
} from '../../../lib/documents';
import { useTeamUsers } from '../../../context/TeamUsersContext';
import { isDocumentOwnerSameAsUser } from '../../../lib/documentUsers';
import { useAuth } from '../../../context/AuthContext';
import { DocumentTypeMenu } from './DocumentTypeMenu';
import { ProcessMenu } from './ProcessMenu';
import { OptionPickerMenu } from './OptionPickerMenu';
import { ConfirmDialog } from '../../../components/dialogs/ConfirmDialog';
import { DarosActionLoadingOverlay } from '../../../components/common/DarosActionLoadingOverlay';
import '../../../components/common/FlashAlert.css';
import { useFlashMessages } from '../../../hooks/useFlashMessages';
import { runWithMinDuration } from '../../../lib/ui/runWithMinDuration';
import { NewDocumentApprovalWorkflowFields, type ApprovalWorkflowMode } from '../../liveCycle';
import { buildLiveMeetingTitle } from '../../liveCycle/utils/liveMeetingTitle';
import { approvalMeetingsApi } from '../../../lib/api/approvalMeetings';
import { DEFAULT_MEETING_JOIN_WINDOW_MS } from '../../../lib/approvalMeetings/meetingJoinWindow';
import { browserTimezone, combineLocalDateAndTime } from '../../../lib/liveMeeting/schedule';
import './NewDocumentView.css';

const DEPARTMENTS = ['Quality', 'Production', 'HR', 'Operations', 'Management'];

type DocumentStructure = '' | 'organisation' | 'daros';

const emptyInternalForm = {
  type: '',
  process: '',
  documentCode: '',
  title: '',
  owner: '',
  approver: '',
};

const emptyExternalForm = {
  type: '',
  process: '',
  externalRef: '',
  externalVersion: '',
  title: '',
  externalIssuer: '',
  department: '',
  approver: '',
};

function LockIcon() {
  return (
    <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
      <rect x="5" y="11" width="14" height="10" rx="2" />
      <path d="M8 11V8a4 4 0 0 1 8 0v3" />
    </svg>
  );
}

const NEW_DOCUMENT_FIELD_HELP = {
  documentType:
    'The kind of document you are registering (for example Form, Procedure, or Policy). It classifies the record and, when using the DAROS structure, is used to build the document code.',
  process:
    'The process or area this document applies to (for example Quality or Production). It shows where the document is used in the organisation and helps route review to the right person.',
  documentOwner:
    'The person who will review this document after you submit it. They use Review and Send for Approval when the document reaches them.',
  finalApprover:
    'Who gives final approval after review. Leave empty to use the reviewer as the only approver. You can also require multiple final approvers (for example HR and Production).',
} as const;

function FieldHelpButton({ title, message }: { title: string; message: string }) {
  const [open, setOpen] = useState(false);

  return (
    <>
      <button
        type="button"
        className="nd-field-help"
        aria-label={`What is ${title}?`}
        onClick={() => setOpen(true)}
      >
        ?
      </button>
      <ConfirmDialog
        open={open}
        title={title}
        message={message}
        confirmLabel="Got it"
        cancelLabel=""
        singleAction
        onConfirm={() => setOpen(false)}
        onCancel={() => setOpen(false)}
      />
    </>
  );
}

function Field({
  label,
  required,
  children,
  hint,
  helpMessage,
}: {
  label: string;
  required?: boolean;
  children: ReactNode;
  hint?: string;
  helpMessage?: string;
}) {
  return (
    <div className="nd-field">
      <div className="nd-label-row">
        <label className="nd-label" aria-required={required ? true : undefined}>
          {label}
        </label>
        {helpMessage ? <FieldHelpButton title={label} message={helpMessage} /> : null}
      </div>
      {children}
      {hint && <span className="nd-hint">{hint}</span>}
    </div>
  );
}

function appendCustomOption(setter: Dispatch<SetStateAction<string[]>>, label: string) {
  setter((prev) => {
    if (prev.some((item) => item.toLowerCase() === label.toLowerCase())) {
      return prev;
    }
    return [...prev, label];
  });
}

interface NewDocumentViewProps {
  onSavedAsDraft?: () => void;
  onSubmittedForApproval?: () => void;
}

function getFileCheckingMessage(file: File) {
  const isPdf =
    file.type === 'application/pdf' || file.name.toLowerCase().endsWith('.pdf');
  return {
    title: isPdf ? 'Checking PDF…' : 'Checking file…',
    subtitle: isPdf
      ? 'Verifying that the PDF can be opened'
      : 'Verifying file type and size',
  };
}

export function NewDocumentView({
  onSavedAsDraft,
  onSubmittedForApproval,
}: NewDocumentViewProps) {
  const { user } = useAuth();
  const teamUsers = useTeamUsers();
  const ownerOptions = teamUsers.map((entry) => entry.name);
  const pageTopRef = useRef<HTMLDivElement>(null);
  const ownerFieldRef = useRef<HTMLDivElement>(null);
  const [documentStructure, setDocumentStructure] = useState<DocumentStructure>('organisation');
  const [origin, setOrigin] = useState<'internal' | 'external'>('internal');
  const [internalForm, setInternalForm] = useState(emptyInternalForm);
  const [externalForm, setExternalForm] = useState(emptyExternalForm);
  const [documents, setDocuments] = useState<DocumentRecord[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const { error, success, successFadingOut, setError, setSuccess, showSuccess, showError } =
    useFlashMessages();
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState('');
  const [fileUploadStatus, setFileUploadStatus] = useState<'idle' | 'checking' | 'success' | 'error'>('idle');
  const [fileCheckingMessage, setFileCheckingMessage] = useState({ title: '', subtitle: '' });
  const [showOwnerConfirmDialog, setShowOwnerConfirmDialog] = useState(false);
  const [ownerConfirmMode, setOwnerConfirmMode] = useState<'owner' | 'submit'>('owner');
  const [pendingOwner, setPendingOwner] = useState('');
  const [selfOwnerConfirmed, setSelfOwnerConfirmed] = useState(false);
  const [customDocumentTypes, setCustomDocumentTypes] = useState<string[]>([]);
  const [customProcesses, setCustomProcesses] = useState<string[]>([]);
  const [customOwners, setCustomOwners] = useState<string[]>([]);
  const [customDepartments, setCustomDepartments] = useState<string[]>([]);
  const [internalApprovalWorkflow, setInternalApprovalWorkflow] =
    useState<ApprovalWorkflowMode>('standard');
  const [externalApprovalWorkflow, setExternalApprovalWorkflow] =
    useState<ApprovalWorkflowMode>('standard');
  const [useMultipleReviewers, setUseMultipleReviewers] = useState(false);
  const [additionalReviewers, setAdditionalReviewers] = useState<string[]>([]);
  const [additionalReviewerDraft, setAdditionalReviewerDraft] = useState('');
  const [useMultipleFinalApprovers, setUseMultipleFinalApprovers] = useState(false);
  const [additionalApprovers, setAdditionalApprovers] = useState<string[]>([]);
  const [additionalApproverDraft, setAdditionalApproverDraft] = useState('');
  const [internalMeetingTitle, setInternalMeetingTitle] = useState('');
  const [internalMeetingDate, setInternalMeetingDate] = useState('');
  const [internalMeetingTime, setInternalMeetingTime] = useState('');
  const [externalMeetingTitle, setExternalMeetingTitle] = useState('');
  const [externalMeetingDate, setExternalMeetingDate] = useState('');
  const [externalMeetingTime, setExternalMeetingTime] = useState('');
  const liveSubmissionKeyRef = useRef<string | null>(null);

  const loadDocuments = useCallback(async () => {
    try {
      const { documents: data } = await api.getDocuments();
      setDocuments(data);
    } catch {
      // Code preview still works without the full register list.
    }
  }, []);

  useEffect(() => {
    loadDocuments();
  }, [loadDocuments]);

  function showFormError(message: string) {
    showError(message);
  }

  function updateInternalField<K extends keyof typeof emptyInternalForm>(
    key: K,
    value: (typeof emptyInternalForm)[K],
  ) {
    setInternalForm((prev) => ({ ...prev, [key]: value }));
  }

  function updateExternalField<K extends keyof typeof emptyExternalForm>(
    key: K,
    value: (typeof emptyExternalForm)[K],
  ) {
    setExternalForm((prev) => ({ ...prev, [key]: value }));
  }

  function handleDocumentStructureChange(value: DocumentStructure) {
    setDocumentStructure(value);
    setInternalForm({
      ...emptyInternalForm,
      type: value === 'daros' ? 'Form' : '',
    });
    resetFileState();
    setSelfOwnerConfirmed(false);
    setPendingOwner('');
  }

  const usesOrganisationStructure = documentStructure === 'organisation';
  const usesDarosStructure = documentStructure === 'daros';
  const hasDocumentStructure = documentStructure !== '';
  const internalFieldsDisabled = origin !== 'internal' || !hasDocumentStructure;
  const internalDetailsEnabled = origin === 'internal' && hasDocumentStructure;
  const externalDetailsEnabled = origin === 'external';
  const externalFieldsDisabled = origin !== 'external' || !externalDetailsEnabled;

  const activeDetailsEnabled =
    origin === 'internal' ? internalDetailsEnabled : externalDetailsEnabled;

  const existingCodes = documents
    .filter((doc) => doc.documentOrigin !== 'External')
    .map((doc) => doc.code);

  const previewCode = useMemo(
    () =>
      usesDarosStructure && internalForm.type && internalForm.process
        ? generateDocumentCode(
            internalForm.type,
            internalForm.process,
            existingCodes.filter(Boolean),
          )
        : '',
    [usesDarosStructure, internalForm.type, internalForm.process, existingCodes],
  );

  const internalLiveMeetingDocumentCode = useMemo(() => {
    if (usesOrganisationStructure) return internalForm.documentCode.trim();
    if (usesDarosStructure) return previewCode;
    return '';
  }, [usesOrganisationStructure, usesDarosStructure, internalForm.documentCode, previewCode]);

  const externalLiveMeetingDocumentCode = useMemo(
    () => externalForm.externalRef.trim(),
    [externalForm.externalRef],
  );

  const internalAutoMeetingTitle = useMemo(
    () => buildLiveMeetingTitle(internalForm.title, internalLiveMeetingDocumentCode),
    [internalForm.title, internalLiveMeetingDocumentCode],
  );

  const externalAutoMeetingTitle = useMemo(
    () => buildLiveMeetingTitle(externalForm.title, externalLiveMeetingDocumentCode),
    [externalForm.title, externalLiveMeetingDocumentCode],
  );

  const activeApprovalWorkflow =
    origin === 'internal' ? internalApprovalWorkflow : externalApprovalWorkflow;

  useEffect(() => {
    if (internalApprovalWorkflow === 'live') {
      setInternalMeetingTitle(internalAutoMeetingTitle);
    }
  }, [internalApprovalWorkflow, internalAutoMeetingTitle]);

  useEffect(() => {
    if (externalApprovalWorkflow === 'live') {
      setExternalMeetingTitle(externalAutoMeetingTitle);
    }
  }, [externalApprovalWorkflow, externalAutoMeetingTitle]);

  const uniqueParticipantNames = (names: string[]) => {
    const seen = new Set<string>();
    const out: string[] = [];
    for (const raw of names) {
      const name = raw.trim();
      if (!name) continue;
      const key = name.toLowerCase();
      if (seen.has(key)) continue;
      seen.add(key);
      out.push(name);
    }
    return out;
  };

  const internalLiveMeetingParticipants = useMemo(() => {
    const reviewer = internalForm.owner.trim();
    const approver = internalForm.approver.trim() || reviewer;
    return uniqueParticipantNames([
      reviewer,
      ...(useMultipleReviewers ? additionalReviewers : []),
      approver,
      ...(useMultipleFinalApprovers ? additionalApprovers : []),
    ]);
  }, [
    internalForm.owner,
    internalForm.approver,
    useMultipleReviewers,
    additionalReviewers,
    useMultipleFinalApprovers,
    additionalApprovers,
  ]);

  const externalLiveMeetingParticipants = useMemo(
    () =>
      uniqueParticipantNames([
        externalForm.approver,
        ...(useMultipleFinalApprovers ? additionalApprovers : []),
      ]),
    [externalForm.approver, useMultipleFinalApprovers, additionalApprovers],
  );

  const isNewDocumentReady = useMemo(() => {
    const hasFile = Boolean(selectedFile) && fileUploadStatus === 'success';
    if (!hasFile) return false;

    if (origin === 'internal') {
      if (!documentStructure) return false;
      const form = internalForm;
      if (!form.type.trim() || !form.process.trim() || !form.title.trim() || !form.owner.trim()) {
        return false;
      }
      if (usesOrganisationStructure && !form.documentCode.trim()) return false;
      if (internalApprovalWorkflow === 'live') {
        if (
          !internalAutoMeetingTitle.trim() ||
          !internalMeetingDate.trim() ||
          !internalMeetingTime.trim()
        ) {
          return false;
        }
      }
      return true;
    }

    const form = externalForm;
    if (
      !form.type.trim() ||
      !form.process.trim() ||
      !form.externalRef.trim() ||
      !form.externalVersion.trim() ||
      !form.title.trim() ||
      !form.externalIssuer.trim() ||
      !form.department.trim() ||
      !form.approver.trim()
    ) {
      return false;
    }
    if (externalApprovalWorkflow === 'live') {
      if (
        !externalAutoMeetingTitle.trim() ||
        !externalMeetingDate.trim() ||
        !externalMeetingTime.trim()
      ) {
        return false;
      }
    }
    return true;
  }, [
    origin,
    documentStructure,
    internalForm,
    externalForm,
    internalAutoMeetingTitle,
    externalAutoMeetingTitle,
    selectedFile,
    fileUploadStatus,
    usesOrganisationStructure,
    internalApprovalWorkflow,
    externalApprovalWorkflow,
    internalMeetingDate,
    internalMeetingTime,
    externalMeetingDate,
    externalMeetingTime,
  ]);

  function resetFileState() {
    setSelectedFile(null);
    setFileError('');
    setFileUploadStatus('idle');
  }

  function handleCancel() {
    setDocumentStructure('organisation');
    setInternalForm(emptyInternalForm);
    setExternalForm(emptyExternalForm);
    setOrigin('internal');
    resetFileState();
    setSelfOwnerConfirmed(false);
    setPendingOwner('');
    setInternalApprovalWorkflow('standard');
    setExternalApprovalWorkflow('standard');
    setInternalMeetingTitle('');
    setInternalMeetingDate('');
    setInternalMeetingTime('');
    setExternalMeetingTitle('');
    setExternalMeetingDate('');
    setExternalMeetingTime('');
    liveSubmissionKeyRef.current = null;
    setSuccess('');
    setError('');
  }

  async function handleFileSelect(file: File | undefined) {
    if (!file || !activeDetailsEnabled) return;

    setFileCheckingMessage(getFileCheckingMessage(file));
    setFileUploadStatus('checking');
    setSelectedFile(null);
    setFileError('');

    const validationError = await verifyDocumentFile(file);

    if (validationError) {
      setFileError(validationError);
      setFileUploadStatus('error');
      return;
    }

    setSelectedFile(file);
    setFileUploadStatus('success');
  }

  function handleOwnerChange(value: string) {
    if (
      origin === 'internal' &&
      value.trim() &&
      isDocumentOwnerSameAsUser(user, value)
    ) {
      setPendingOwner(value);
      setOwnerConfirmMode('owner');
      setShowOwnerConfirmDialog(true);
      return;
    }

    setSelfOwnerConfirmed(false);
    updateInternalField('owner', value);
  }

  function handleSubmitForReviewClick() {
    if (
      origin === 'internal' &&
      isDocumentOwnerSameAsUser(user, internalForm.owner) &&
      !selfOwnerConfirmed
    ) {
      setOwnerConfirmMode('submit');
      setShowOwnerConfirmDialog(true);
      return;
    }

    void handleSave(false);
  }

  function handleConfirmOwnerDialog() {
    setShowOwnerConfirmDialog(false);

    if (ownerConfirmMode === 'owner') {
      updateInternalField('owner', pendingOwner);
      setSelfOwnerConfirmed(true);
      setPendingOwner('');
      return;
    }

    setSelfOwnerConfirmed(true);
    void handleSave(false);
  }

  function handleCancelOwnerDialog() {
    setShowOwnerConfirmDialog(false);
    setPendingOwner('');

    if (ownerConfirmMode === 'submit') {
      handleChangeDocumentOwner();
      return;
    }
  }

  function handleChangeDocumentOwner() {
    setSelfOwnerConfirmed(false);
    window.setTimeout(() => {
      ownerFieldRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      ownerFieldRef.current?.querySelector<HTMLElement>('.dt-menu-trigger')?.focus();
    }, 0);
  }

  async function handleSave(asDraft = true) {
    const activeForm = origin === 'internal' ? internalForm : externalForm;
    if (origin === 'external' && !externalForm.externalVersion.trim()) {
      showFormError('Version / Edition is required for external documents.');
      return;
    }

    if (origin === 'internal' && !documentStructure) {
      showFormError('Please select a document structure option.');
      return;
    }

    if (origin === 'internal' && !internalForm.owner.trim()) {
      showFormError('Document owner is required.');
      return;
    }

    if (origin === 'external' && !externalForm.approver.trim()) {
      showFormError('Final approver is required for external references.');
      return;
    }

    const isSelfOwner =
      origin === 'internal' && isDocumentOwnerSameAsUser(user, internalForm.owner.trim());

    if (!asDraft && isSelfOwner && !selectedFile) {
      showFormError('Upload a document file before submitting for review.');
      return;
    }

    const liveMeetingTitle =
      origin === 'internal'
        ? internalMeetingTitle.trim() || internalAutoMeetingTitle.trim()
        : externalMeetingTitle.trim() || externalAutoMeetingTitle.trim();
    const liveMeetingDate = origin === 'internal' ? internalMeetingDate : externalMeetingDate;
    const liveMeetingTime = origin === 'internal' ? internalMeetingTime : externalMeetingTime;

    if (!asDraft && activeApprovalWorkflow === 'live') {
      if (!selectedFile) {
        showFormError('Upload a document file before scheduling a live approval session.');
        return;
      }
      if (!liveMeetingTitle) {
        showFormError('Meeting title is required for live approval.');
        return;
      }
      if (!liveMeetingDate.trim() || !liveMeetingTime.trim()) {
        showFormError('Meeting date and time are required for live approval.');
        return;
      }
      try {
        combineLocalDateAndTime(liveMeetingDate, liveMeetingTime);
      } catch (err) {
        showFormError(err instanceof Error ? err.message : 'Invalid meeting schedule');
        return;
      }
    }

    if (!activeForm.type.trim()) {
      showFormError('Document type is required.');
      return;
    }

    if (!activeForm.process.trim()) {
      showFormError('Process is required.');
      return;
    }

    if (!activeForm.title.trim()) {
      showFormError('Document title is required.');
      return;
    }

    if (origin === 'internal' && usesOrganisationStructure && !internalForm.documentCode.trim()) {
      showFormError('Document code is required when using your organisation’s structure.');
      return;
    }

    const internalCodesInUse = documents
      .filter((doc) => doc.documentOrigin !== 'External')
      .map((doc) => doc.code)
      .filter(Boolean);
    if (
      origin === 'internal' &&
      usesOrganisationStructure &&
      internalCodesInUse.some(
        (code) => code.toLowerCase() === internalForm.documentCode.trim().toLowerCase(),
      )
    ) {
      showFormError('This document code is already in use.');
      return;
    }

    setIsSaving(true);

    try {
      let result: {
        savedDocument: DocumentRecord;
        notify?: string;
        afterSave?: () => void;
      } = await runWithMinDuration(async () => {
        const payload: CreateDocumentPayload = {
          type: activeForm.type.trim(),
          hasIso: origin === 'internal' && usesOrganisationStructure,
          ...(origin === 'internal' && usesOrganisationStructure
            ? { code: internalForm.documentCode.trim() }
            : {}),
          process: activeForm.process.trim(),
          title: activeForm.title.trim(),
          ...(origin === 'internal' ? { version: 0 } : {}),
          documentOrigin: origin === 'internal' ? 'Internal' : 'External',
          status: 'Draft',
          owner: origin === 'internal' ? internalForm.owner.trim() : undefined,
          approver:
            origin === 'internal'
              ? internalForm.approver.trim() || internalForm.owner.trim() || undefined
              : externalForm.approver.trim() || undefined,
          additionalReviewers:
            origin === 'internal' && useMultipleReviewers && additionalReviewers.length > 0
              ? additionalReviewers
              : undefined,
          additionalApprovers:
            useMultipleFinalApprovers && additionalApprovers.length > 0 ? additionalApprovers : undefined,
          department: origin === 'external' ? externalForm.department || undefined : undefined,
          externalRef:
            origin === 'external' ? externalForm.externalRef.trim() || undefined : undefined,
          externalVersion:
            origin === 'external' ? externalForm.externalVersion.trim() : undefined,
        };

        const { document } = await api.createDocument(payload);
        let savedDocument = document;

        if (selectedFile) {
          await api.uploadDocumentFile(document.id, selectedFile);
          const { document: withFile } = await api.updateDocument(document.id, {
            fileFormat: fileFormatFromUpload(selectedFile),
            fileName: selectedFile.name,
          });
          savedDocument = withFile;
        }

        if (asDraft) {
          return {
            savedDocument,
            afterSave: () => onSavedAsDraft?.(),
          };
        }

        if (activeApprovalWorkflow === 'live') {
          const savedLabel =
            origin === 'external'
              ? savedDocument.externalRef || savedDocument.title
              : savedDocument.code || savedDocument.title;
          const scheduledStartsAt = combineLocalDateAndTime(liveMeetingDate, liveMeetingTime);
          const scheduledEndsAt = new Date(
            new Date(scheduledStartsAt).getTime() + DEFAULT_MEETING_JOIN_WINDOW_MS,
          ).toISOString();
          if (!liveSubmissionKeyRef.current) {
            liveSubmissionKeyRef.current = crypto.randomUUID();
          }
          await approvalMeetingsApi.createMeeting({
            documentId: savedDocument.id,
            scheduledStartsAt,
            scheduledEndsAt,
            timezone: browserTimezone(),
            title: liveMeetingTitle,
            clientSubmissionKey: liveSubmissionKeyRef.current,
            sendInvitations: true,
          });
          const liveNotify =
            origin === 'external'
              ? `Live approval scheduled for external reference "${savedLabel}". Approver(s) were notified in Daros.`
              : `Live review scheduled for "${savedLabel}". Reviewer and approver were notified in Daros.`;
          return {
            savedDocument,
            notify: liveNotify,
            afterSave: () => onSubmittedForApproval?.(),
          };
        }

        const savedLabel =
          origin === 'external'
            ? savedDocument.externalRef || savedDocument.title
            : savedDocument.code || savedDocument.title;
        await api.submitDocumentForApproval(savedDocument.id);
        return {
          savedDocument,
          notify:
            origin === 'external'
              ? `External reference "${savedLabel}" submitted for approval.`
              : isSelfOwner
                ? `Document "${savedLabel}" submitted. Open it to review and approve when ready.`
                : `Document "${savedLabel}" submitted for review.`,
          afterSave: () => onSubmittedForApproval?.(),
        };
      });

      setDocuments((prev) => [result.savedDocument, ...prev]);
      setDocumentStructure('organisation');
      setInternalForm(emptyInternalForm);
      setExternalForm(emptyExternalForm);
      resetFileState();
      setInternalApprovalWorkflow('standard');
      setExternalApprovalWorkflow('standard');
      setInternalMeetingTitle('');
      setInternalMeetingDate('');
      setInternalMeetingTime('');
      setExternalMeetingTitle('');
      setExternalMeetingDate('');
      setExternalMeetingTime('');
      liveSubmissionKeyRef.current = null;

      if (result.notify) {
        showSuccess(result.notify);
      }
      result.afterSave?.();
    } catch (err) {
      showFormError(err instanceof Error ? err.message : 'Failed to save document');
    } finally {
      setIsSaving(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    handleSave(true);
  }

  const formActionBusy = isSaving || fileUploadStatus === 'checking';

  return (
    <div className="nd-page" ref={pageTopRef}>
      <DarosActionLoadingOverlay
        active={formActionBusy}
        label={fileUploadStatus === 'checking' ? 'Checking file…' : 'Processing…'}
      />
      {(error || success) && (
        <div
          className={`nd-alert ${error ? 'nd-alert-error' : 'nd-alert-success flash-alert-success'}${
            success && successFadingOut ? ' flash-alert-fade-out' : ''
          }`}
        >
          {error || success}
        </div>
      )}

      <form onSubmit={handleSubmit} className="nd-form">
        <div className="nd-setup-grid">
          <section className="nd-section nd-setup-panel">
            <div className="nd-section-head nd-section-head--compact">
              <div className="nd-section-num">1</div>
              <div>
                <h2 className="nd-section-title">Document Structure</h2>
                <p className="nd-section-desc">Choose who defines document codes and names.</p>
              </div>
            </div>

            <div className="nd-origin-cards nd-origin-cards--stacked">
              <button
                type="button"
                className={`nd-origin-card ${documentStructure === 'organisation' ? 'active' : ''}`}
                onClick={() => handleDocumentStructureChange('organisation')}
              >
                <span className={`nd-radio ${documentStructure === 'organisation' ? 'checked' : ''}`} />
                <div>
                  <strong>Use my organisation&apos;s existing structure</strong>
                  <p>I already have document codes and naming conventions.</p>
                </div>
              </button>
              <button
                type="button"
                className={`nd-origin-card ${documentStructure === 'daros' ? 'active' : ''}`}
                onClick={() => handleDocumentStructureChange('daros')}
              >
                <span className={`nd-radio ${documentStructure === 'daros' ? 'checked' : ''}`} />
                <div>
                  <strong>Create a structure with DAROS</strong>
                  <p>DAROS will generate document codes automatically based on document type and process.</p>
                </div>
              </button>
            </div>
          </section>

          <section className="nd-section nd-setup-panel">
            <div className="nd-section-head nd-section-head--compact">
              <div className="nd-section-num">2</div>
              <div>
                <h2 className="nd-section-title">Document Origin</h2>
                <p className="nd-section-desc">
                  Keep a controlled reference as Internal and External documents.
                </p>
              </div>
            </div>

            <div className="nd-origin-cards nd-origin-cards--stacked">
              <button
                type="button"
                className={`nd-origin-card ${origin === 'internal' ? 'active' : ''}`}
                onClick={() => {
                  setOrigin('internal');
                  resetFileState();
                }}
              >
                <span className={`nd-radio ${origin === 'internal' ? 'checked' : ''}`} />
                <div>
                  <strong>Internal</strong>
                  <p>Document created within the organisation.</p>
                </div>
              </button>
              <button
                type="button"
                className={`nd-origin-card ${origin === 'external' ? 'active' : ''}`}
                onClick={() => {
                  setOrigin('external');
                  resetFileState();
                }}
              >
                <span className={`nd-radio ${origin === 'external' ? 'checked' : ''}`} />
                <div>
                  <strong>External</strong>
                  <p>Document created and controlled by an external organisation.</p>
                </div>
              </button>
            </div>
          </section>
        </div>

        {/* Section 3: Document Information */}
        <section className={`nd-section ${origin === 'internal' && !hasDocumentStructure ? 'nd-section-locked' : ''}`}>
          <div className="nd-section-head">
            <div className="nd-section-num">3</div>
            <div>
              <h2 className="nd-section-title">Document Information</h2>
              <p className="nd-section-desc">
                Complete the form for the origin selected in step 2.
              </p>
            </div>
          </div>

          <div className="nd-info-grid">
            {/* Internal panel */}
            <div className={`nd-info-panel ${origin === 'internal' ? 'active' : 'inactive'}`}>
              <div className="nd-info-panel-head nd-info-panel-head--simple">
                <h3>Document Information (Internal)</h3>
                {usesOrganisationStructure ? (
                  <span className="nd-badge nd-badge-amber">Your organisation&apos;s codes and naming</span>
                ) : null}
                {usesDarosStructure ? (
                  <span className="nd-badge nd-badge-green">Auto-controlled by DAROS</span>
                ) : null}
              </div>
              <div className="nd-fields">
                <Field label="Document Type" required helpMessage={NEW_DOCUMENT_FIELD_HELP.documentType}>
                  <DocumentTypeMenu
                    value={internalForm.type}
                    onChange={(v) => updateInternalField('type', v)}
                    disabled={internalFieldsDisabled}
                    customOptions={customDocumentTypes}
                    onAddCustomOption={(label) => appendCustomOption(setCustomDocumentTypes, label)}
                  />
                </Field>
                {hasDocumentStructure ? (
                  <div className="nd-field-row">
                    <Field label="Process" required helpMessage={NEW_DOCUMENT_FIELD_HELP.process}>
                      <ProcessMenu
                        value={internalForm.process}
                        onChange={(v) => updateInternalField('process', v)}
                        disabled={internalFieldsDisabled}
                        customOptions={customProcesses}
                        onAddCustomOption={(label) => appendCustomOption(setCustomProcesses, label)}
                      />
                    </Field>
                    <Field
                      label="Document Code"
                      required={usesOrganisationStructure}
                      hint={
                        usesOrganisationStructure
                          ? 'Enter the code from your document control system'
                          : 'Automatically generated from document type and process'
                      }
                    >
                      {usesOrganisationStructure ? (
                        <input
                          className="nd-input"
                          placeholder="e.g. QMS-PR-0042"
                          value={internalForm.documentCode}
                          onChange={(e) => updateInternalField('documentCode', e.target.value)}
                          disabled={internalFieldsDisabled}
                          required={origin === 'internal'}
                        />
                      ) : (
                        <div className="nd-locked-input">
                          <input className="nd-input" value={previewCode || '—'} readOnly />
                          <LockIcon />
                        </div>
                      )}
                    </Field>
                  </div>
                ) : null}
                <Field label="Document Title" required>
                  <input
                    className="nd-input"
                    placeholder="Enter document title"
                    value={internalForm.title}
                    onChange={(e) => updateInternalField('title', e.target.value)}
                    disabled={internalFieldsDisabled}
                    required={origin === 'internal'}
                  />
                </Field>
                <div ref={ownerFieldRef} className="nd-field-row nd-field-row--people">
                  <Field
                    label="Document Owner (Reviewer)"
                    required
                    helpMessage={NEW_DOCUMENT_FIELD_HELP.documentOwner}
                  >
                    <OptionPickerMenu
                      panelLabel="Document Owner (Reviewer)"
                      value={internalForm.owner}
                      onChange={handleOwnerChange}
                      options={ownerOptions}
                      customOptions={customOwners}
                      onAddCustomOption={(label) => appendCustomOption(setCustomOwners, label)}
                      placeholder="Select reviewer…"
                      disabled={internalFieldsDisabled}
                    />
                  </Field>
                  <div className="nd-field nd-field-side">
                    <span className="nd-side-label">Multiple Reviewers</span>
                    <label className="nd-side-checkbox">
                      <input
                        type="checkbox"
                        checked={useMultipleReviewers}
                        onChange={(e) => {
                          setUseMultipleReviewers(e.target.checked);
                          if (!e.target.checked) {
                            setAdditionalReviewers([]);
                            setAdditionalReviewerDraft('');
                          }
                        }}
                        disabled={internalFieldsDisabled}
                      />
                      <span>Require more than one person to give review</span>
                    </label>
                  </div>
                </div>
                {useMultipleReviewers ? (
                  <div className="nd-multi-approvers">
                    <p className="nd-multi-approvers-hint">
                      The primary document owner above is always required as a reviewer. Add other
                      reviewers below (each must review before final approval).
                    </p>
                    <ul className="nd-multi-approvers-list">
                      {additionalReviewers.map((name, index) => (
                        <li key={`${name}-${index}`} className="nd-multi-approvers-item">
                          <span>{name}</span>
                          <button
                            type="button"
                            className="nd-multi-approvers-remove"
                            onClick={() =>
                              setAdditionalReviewers((items) => items.filter((_, i) => i !== index))
                            }
                          >
                            Remove
                          </button>
                        </li>
                      ))}
                    </ul>
                    <div className="nd-multi-approvers-add">
                      <OptionPickerMenu
                        panelLabel="Additional reviewer"
                        value={additionalReviewerDraft}
                        onChange={setAdditionalReviewerDraft}
                        options={ownerOptions}
                        customOptions={customOwners}
                        onAddCustomOption={(label) => appendCustomOption(setCustomOwners, label)}
                        placeholder="Select reviewer…"
                        disabled={internalFieldsDisabled}
                      />
                      <button
                        type="button"
                        className="nd-btn nd-btn-outline"
                        disabled={!additionalReviewerDraft.trim()}
                        onClick={() => {
                          const next = additionalReviewerDraft.trim();
                          if (!next) return;
                          const primary = internalForm.owner.trim();
                          if (
                            next.toLowerCase() === primary.toLowerCase() ||
                            additionalReviewers.some((item) => item.toLowerCase() === next.toLowerCase())
                          ) {
                            showError('This person is already listed as a reviewer.');
                            return;
                          }
                          setAdditionalReviewers((items) => [...items, next]);
                          setAdditionalReviewerDraft('');
                        }}
                      >
                        Add reviewer
                      </button>
                    </div>
                  </div>
                ) : null}
                <div className="nd-field-row nd-field-row--people">
                  <Field label="Final Approver" helpMessage={NEW_DOCUMENT_FIELD_HELP.finalApprover}>
                    <OptionPickerMenu
                      panelLabel="Final Approver"
                      value={internalForm.approver}
                      onChange={(value) => updateInternalField('approver', value)}
                      options={ownerOptions}
                      customOptions={customOwners}
                      onAddCustomOption={(label) => appendCustomOption(setCustomOwners, label)}
                      placeholder="Same as reviewer (default)"
                      disabled={internalFieldsDisabled}
                    />
                  </Field>
                  <div className="nd-field nd-field-side">
                    <span className="nd-side-label">Multiple approvers</span>
                    <label className="nd-side-checkbox">
                      <input
                        type="checkbox"
                        checked={useMultipleFinalApprovers}
                        onChange={(e) => {
                          setUseMultipleFinalApprovers(e.target.checked);
                          if (!e.target.checked) {
                            setAdditionalApprovers([]);
                            setAdditionalApproverDraft('');
                          }
                        }}
                        disabled={internalFieldsDisabled}
                      />
                      <span>Require more than one person to give approval</span>
                    </label>
                  </div>
                </div>
                {useMultipleFinalApprovers ? (
                  <div className="nd-multi-approvers">
                    <p className="nd-multi-approvers-hint">
                      The primary final approver above is always required. Add other approvers below
                      (each must approve before the document becomes Active).
                    </p>
                    <ul className="nd-multi-approvers-list">
                      {additionalApprovers.map((name, index) => (
                        <li key={`${name}-${index}`} className="nd-multi-approvers-item">
                          <span>{name}</span>
                          <button
                            type="button"
                            className="nd-multi-approvers-remove"
                            onClick={() =>
                              setAdditionalApprovers((items) => items.filter((_, i) => i !== index))
                            }
                          >
                            Remove
                          </button>
                        </li>
                      ))}
                    </ul>
                    <div className="nd-multi-approvers-add">
                      <OptionPickerMenu
                        panelLabel="Additional final approver"
                        value={additionalApproverDraft}
                        onChange={setAdditionalApproverDraft}
                        options={ownerOptions}
                        customOptions={customOwners}
                        onAddCustomOption={(label) => appendCustomOption(setCustomOwners, label)}
                        placeholder="Select approver…"
                        disabled={internalFieldsDisabled}
                      />
                      <button
                        type="button"
                        className="nd-btn nd-btn-outline"
                        disabled={!additionalApproverDraft.trim()}
                        onClick={() => {
                          const next = additionalApproverDraft.trim();
                          if (!next) return;
                          const primary =
                            internalForm.approver.trim() || internalForm.owner.trim();
                          if (
                            next.toLowerCase() === primary.toLowerCase() ||
                            additionalApprovers.some((item) => item.toLowerCase() === next.toLowerCase())
                          ) {
                            showError('This person is already listed as a final approver.');
                            return;
                          }
                          setAdditionalApprovers((items) => [...items, next]);
                          setAdditionalApproverDraft('');
                        }}
                      >
                        Add approver
                      </button>
                    </div>
                  </div>
                ) : null}
                <div className="nd-approval-workflow-block">
                  <NewDocumentApprovalWorkflowFields
                    disabled={internalFieldsDisabled}
                    workflow={internalApprovalWorkflow}
                    onWorkflowChange={setInternalApprovalWorkflow}
                    meetingTitle={internalMeetingTitle}
                    onMeetingTitleChange={setInternalMeetingTitle}
                    meetingDate={internalMeetingDate}
                    onMeetingDateChange={setInternalMeetingDate}
                    meetingTime={internalMeetingTime}
                    onMeetingTimeChange={setInternalMeetingTime}
                    autoMeetingTitle={internalAutoMeetingTitle}
                    participants={internalLiveMeetingParticipants}
                  />
                </div>
              </div>
            </div>

            {/* External panel */}
            <div className={`nd-info-panel ${origin === 'external' ? 'active' : 'inactive'}`}>
              <div className="nd-info-panel-head nd-info-panel-head--simple">
                <h3>Document Information (External)</h3>
                <span className="nd-badge nd-badge-blue">Control reference only</span>
              </div>
              <div className="nd-fields nd-fields--external">
                <Field label="Document Type" required helpMessage={NEW_DOCUMENT_FIELD_HELP.documentType}>
                  <DocumentTypeMenu
                    value={externalForm.type}
                    onChange={(v) => updateExternalField('type', v)}
                    disabled={externalFieldsDisabled}
                    customOptions={customDocumentTypes}
                    onAddCustomOption={(label) => appendCustomOption(setCustomDocumentTypes, label)}
                  />
                </Field>
                <div className="nd-field-row">
                  <Field label="Process" required helpMessage={NEW_DOCUMENT_FIELD_HELP.process}>
                    <ProcessMenu
                      value={externalForm.process}
                      onChange={(v) => updateExternalField('process', v)}
                      disabled={externalFieldsDisabled}
                      customOptions={customProcesses}
                      onAddCustomOption={(label) => appendCustomOption(setCustomProcesses, label)}
                    />
                  </Field>
                  <Field label="External Document Reference" required>
                    <input
                      className="nd-input"
                      placeholder="Enter external reference"
                      value={externalForm.externalRef}
                      onChange={(e) => updateExternalField('externalRef', e.target.value)}
                      disabled={externalFieldsDisabled}
                    />
                  </Field>
                </div>
                <Field label="Document Title" required>
                  <input
                    className="nd-input"
                    placeholder="Enter document title"
                    value={externalForm.title}
                    onChange={(e) => updateExternalField('title', e.target.value)}
                    disabled={externalFieldsDisabled}
                    required={origin === 'external'}
                  />
                </Field>
                <div className="nd-field-row">
                  <Field label="Version / Edition" required>
                    <input
                      className="nd-input"
                      placeholder="e.g. 1.0, Rev 2"
                      value={externalForm.externalVersion}
                      onChange={(e) => updateExternalField('externalVersion', e.target.value)}
                      disabled={externalFieldsDisabled}
                      required={origin === 'external'}
                    />
                  </Field>
                  <Field label="External Issuer" required>
                    <input
                      className="nd-input"
                      placeholder="Organisation name"
                      value={externalForm.externalIssuer}
                      onChange={(e) => updateExternalField('externalIssuer', e.target.value)}
                      disabled={externalFieldsDisabled}
                    />
                  </Field>
                </div>
                <Field label="Department" required>
                  <OptionPickerMenu
                    panelLabel="Department"
                    value={externalForm.department}
                    onChange={(v) => updateExternalField('department', v)}
                    options={DEPARTMENTS}
                    customOptions={customDepartments}
                    onAddCustomOption={(label) => appendCustomOption(setCustomDepartments, label)}
                    placeholder="Select department"
                    disabled={externalFieldsDisabled}
                  />
                </Field>
                <div className="nd-field-row nd-field-row--people">
                  <Field label="Final Approver" required helpMessage={NEW_DOCUMENT_FIELD_HELP.finalApprover}>
                    <OptionPickerMenu
                      panelLabel="Final Approver"
                      value={externalForm.approver}
                      onChange={(value) => updateExternalField('approver', value)}
                      options={ownerOptions}
                      customOptions={customOwners}
                      onAddCustomOption={(label) => appendCustomOption(setCustomOwners, label)}
                      placeholder="Select approver…"
                      disabled={externalFieldsDisabled}
                    />
                  </Field>
                  <div className="nd-field nd-field-side">
                    <span className="nd-side-label">Multiple approvers</span>
                    <label className="nd-side-checkbox">
                      <input
                        type="checkbox"
                        checked={useMultipleFinalApprovers}
                        onChange={(e) => {
                          setUseMultipleFinalApprovers(e.target.checked);
                          if (!e.target.checked) {
                            setAdditionalApprovers([]);
                            setAdditionalApproverDraft('');
                          }
                        }}
                        disabled={externalFieldsDisabled}
                      />
                      <span>Require more than one person to give approval</span>
                    </label>
                  </div>
                </div>
                {useMultipleFinalApprovers ? (
                  <div className="nd-multi-approvers">
                    <p className="nd-multi-approvers-hint">
                      The primary final approver above is always required. Add other approvers below (each must
                      approve before the reference becomes Active).
                    </p>
                    <ul className="nd-multi-approvers-list">
                      {additionalApprovers.map((name, index) => (
                        <li key={`ext-${name}-${index}`} className="nd-multi-approvers-item">
                          <span>{name}</span>
                          <button
                            type="button"
                            className="nd-multi-approvers-remove"
                            onClick={() =>
                              setAdditionalApprovers((items) => items.filter((_, i) => i !== index))
                            }
                          >
                            Remove
                          </button>
                        </li>
                      ))}
                    </ul>
                    <div className="nd-multi-approvers-add">
                      <OptionPickerMenu
                        panelLabel="Additional final approver"
                        value={additionalApproverDraft}
                        onChange={setAdditionalApproverDraft}
                        options={ownerOptions}
                        customOptions={customOwners}
                        onAddCustomOption={(label) => appendCustomOption(setCustomOwners, label)}
                        placeholder="Select approver…"
                        disabled={externalFieldsDisabled}
                      />
                      <button
                        type="button"
                        className="nd-btn nd-btn-outline"
                        disabled={!additionalApproverDraft.trim() || externalFieldsDisabled}
                        onClick={() => {
                          const next = additionalApproverDraft.trim();
                          if (!next) return;
                          const primary = externalForm.approver.trim();
                          if (
                            next.toLowerCase() === primary.toLowerCase() ||
                            additionalApprovers.some((item) => item.toLowerCase() === next.toLowerCase())
                          ) {
                            showError('This person is already listed as a final approver.');
                            return;
                          }
                          setAdditionalApprovers((items) => [...items, next]);
                          setAdditionalApproverDraft('');
                        }}
                      >
                        Add approver
                      </button>
                    </div>
                  </div>
                ) : null}
                <div className="nd-approval-workflow-block">
                <NewDocumentApprovalWorkflowFields
                  disabled={externalFieldsDisabled}
                  workflow={externalApprovalWorkflow}
                  onWorkflowChange={setExternalApprovalWorkflow}
                  meetingTitle={externalMeetingTitle}
                  onMeetingTitleChange={setExternalMeetingTitle}
                  meetingDate={externalMeetingDate}
                  onMeetingDateChange={setExternalMeetingDate}
                  meetingTime={externalMeetingTime}
                  onMeetingTimeChange={setExternalMeetingTime}
                  autoMeetingTitle={externalAutoMeetingTitle}
                  participants={externalLiveMeetingParticipants}
                  approvalOnly
                />
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Section 4: Document File */}
        <section className={`nd-section ${!activeDetailsEnabled ? 'nd-section-locked' : ''}`}>
          <div className="nd-section-head">
            <div className="nd-section-num">4</div>
            <div>
              <h2 className="nd-section-title">Document File</h2>
              <p className="nd-section-desc">
                Upload the controlled document file once the information above is complete.
              </p>
            </div>
          </div>

          <div
            className={`nd-upload-zone ${
              fileUploadStatus === 'checking'
                ? 'is-checking'
                : fileUploadStatus === 'success' && selectedFile
                  ? 'is-success has-file'
                  : selectedFile
                    ? 'has-file'
                    : fileUploadStatus === 'error'
                      ? 'is-error'
                      : ''
            }`}
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              if (activeDetailsEnabled && fileUploadStatus !== 'checking') {
                void handleFileSelect(e.dataTransfer.files[0]);
              }
            }}
          >
            {fileUploadStatus === 'checking' ? (
              <>
                <div className="nd-upload-spinner" aria-hidden="true" />
                <p className="nd-upload-title">{fileCheckingMessage.title}</p>
                <p className="nd-upload-sub">{fileCheckingMessage.subtitle}</p>
              </>
            ) : fileUploadStatus === 'success' && selectedFile ? (
              <>
                <div className="nd-upload-success-icon" aria-hidden="true">
                  <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                    <path className="nd-upload-check-path" d="M20 6 9 17l-5-5" />
                  </svg>
                </div>
                <p className="nd-upload-title nd-upload-success-title">Document uploaded successfully</p>
                <p className="nd-upload-sub">{selectedFile.name} · {formatFileSize(selectedFile.size)}</p>
              </>
            ) : (
              <>
                <div className="nd-upload-icon">
                  <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
                    <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                    <path d="M14 2v6h6" />
                  </svg>
                </div>
                <p className="nd-upload-title">
                  {selectedFile ? selectedFile.name : 'Drag and drop your file here'}
                </p>
                <p className="nd-upload-sub">
                  {selectedFile
                    ? `${formatFileSize(selectedFile.size)} · Ready to upload`
                    : 'or click to browse from your computer'}
                </p>
              </>
            )}
            <div className="nd-upload-actions">
              <label
                className={`nd-btn nd-btn-outline nd-upload-btn ${
                  !activeDetailsEnabled || fileUploadStatus === 'checking' ? 'disabled' : ''
                }`}
              >
                {selectedFile ? 'Replace File' : 'Browse File'}
                <input
                  type="file"
                  hidden
                  disabled={!activeDetailsEnabled || fileUploadStatus === 'checking'}
                  accept={DOCUMENT_UPLOAD_ACCEPT}
                  onChange={(e) => {
                    void handleFileSelect(e.target.files?.[0]);
                    e.target.value = '';
                  }}
                />
              </label>
              {selectedFile && fileUploadStatus !== 'checking' && (
                <button
                  type="button"
                  className="nd-btn nd-btn-ghost"
                  onClick={() => {
                    resetFileState();
                  }}
                >
                  Remove
                </button>
              )}
            </div>
            <p className="nd-upload-formats">
              Common formats: PDF, Office, images, text, audio, and video · Max file size: 50 MB
            </p>
            {fileError && <p className="nd-upload-error">{fileError}</p>}
          </div>
        </section>

        <div className="nd-form-footer">
          {!isNewDocumentReady && !isSaving ? (
            <p className="nd-form-footer-hint" role="status">
              Enter all source and destination details.
            </p>
          ) : (
            <span className="nd-form-footer-spacer" aria-hidden="true" />
          )}
          <div className="nd-form-footer-actions">
            <button type="button" className="nd-btn nd-btn-ghost" onClick={handleCancel} disabled={isSaving}>
              Cancel
            </button>
            <button
              type="button"
              className="nd-btn nd-btn-outline"
              disabled={isSaving || !isNewDocumentReady}
              onClick={() => handleSave(true)}
            >
              {isSaving ? 'Saving...' : 'Save as Draft'}
            </button>
            <button
              type="button"
              className="nd-btn nd-btn-primary"
              disabled={isSaving || !isNewDocumentReady}
              onClick={handleSubmitForReviewClick}
            >
              {isSaving
                ? 'Saving...'
                : activeApprovalWorkflow === 'live'
                  ? 'Schedule live meeting'
                  : origin === 'external'
                    ? 'Submit for Approval'
                    : 'Submit for Review'}
            </button>
          </div>
        </div>
      </form>

      <ConfirmDialog
        open={showOwnerConfirmDialog}
        title={
          ownerConfirmMode === 'owner'
            ? 'You are the reviewer'
            : 'Submit for your own review'
        }
        message={
          ownerConfirmMode === 'owner'
            ? 'You selected yourself as the reviewer. After submit, open the document and use Review and Send for Approval. If you are also the final approver, approve it on the next step. Continue?'
            : 'You are submitting this document to yourself for review. After submit, open it and use Review and Send for Approval, then Approve if you are the final approver. Continue?'
        }
        confirmLabel="Yes, continue"
        cancelLabel="Choose a different reviewer"
        onConfirm={handleConfirmOwnerDialog}
        onCancel={handleCancelOwnerDialog}
      />
    </div>
  );
}
