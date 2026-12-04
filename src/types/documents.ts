export type { DocumentType } from '../data/documentTypes';

export type DocumentStatus = 'Active' | 'Draft' | 'Obsolete';

export interface DocumentPublishedBaseline {
  version: number;
  title: string;
  type: string;
  process: string;
  owner: string;
  approver?: string;
  approvedBy?: string;
  department?: string;
  effectiveDate: string;
  nextReviewDate: string;
  fileName?: string;
  fileFormat?: 'pdf' | 'image' | 'text' | 'video' | 'audio' | 'office' | 'other' | 'word';
  sourceContent?: string;
  reviewFrequency?: string;
  repository?: string;
  location?: string;
  distribution?: string;
  distributionIndividuals?: string;
  retentionPeriod?: string;
  retentionNotes?: string;
  disposition?: string;
  comments?: string;
}

export interface DocumentRecord {
  id: string;
  code: string;
  title: string;
  version: number;
  type: string;
  hasIso?: boolean;
  process: string;
  owner: string;
  effectiveDate: string;
  nextReviewDate: string;
  status: DocumentStatus;
  documentOrigin?: string;
  externalRef?: string;
  externalVersion?: string;
  fileName?: string;
  fileFormat?: 'pdf' | 'image' | 'text' | 'video' | 'audio' | 'office' | 'other' | 'word';
  sourceContent?: string;
  sourceModified?: boolean;
  approver?: string;
  approvedBy?: string;
  reviewedAt?: string;
  reviewedBy?: string;
  department?: string;
  reviewFrequency?: string;
  repository?: string;
  location?: string;
  distribution?: string;
  distributionIndividuals?: string;
  retentionPeriod?: string;
  retentionNotes?: string;
  disposition?: string;
  comments?: string;
  createdAt?: string;
  createdBy?: string;
  submittedAt?: string;
  rejectionReason?: string;
  rejectedAt?: string;
  rejectedBy?: string;
  rejectionStage?: 'review' | 'approval';
  publishedBaseline?: DocumentPublishedBaseline;
  revisionStartedBy?: string;
  revisionTargetVersion?: number;
  revisionFileUpdated?: boolean;
  lastSubmittedBy?: string;
  approvalWorkflow?: 'standard' | 'live';
  activeApprovalMeetingId?: string;
  /** Set when final approval happened inside a Daros Live session. */
  approvedViaLiveMeeting?: boolean;
  additionalReviewers?: string[];
  reviewSignoffs?: Array<{ email: string; name: string; at: string }>;
  additionalApprovers?: string[];
  approvalSignoffs?: Array<{ email: string; name: string; at: string }>;
}

export interface CreateDocumentPayload {
  type: string;
  hasIso?: boolean;
  code?: string;
  process: string;
  title: string;
  version?: number;
  documentOrigin?: string;
  externalRef?: string;
  externalVersion?: string;
  owner?: string;
  approver?: string;
  additionalReviewers?: string[];
  additionalApprovers?: string[];
  approvedBy?: string;
  reviewedAt?: string;
  reviewedBy?: string;
  department?: string;
  effectiveDate?: string;
  reviewFrequency?: string;
  nextReviewDate?: string;
  repository?: string;
  location?: string;
  distribution?: string;
  distributionIndividuals?: string;
  retentionPeriod?: string;
  retentionNotes?: string;
  disposition?: string;
  comments?: string;
  status?: DocumentRecord['status'];
}

export interface UpdateDocumentPayload {
  /** Start a new controlled revision from an approved (Active) document. */
  beginRevision?: boolean;
  type?: string;
  hasIso?: boolean;
  process?: string;
  title?: string;
  version?: number;
  status?: DocumentRecord['status'];
  documentOrigin?: string;
  externalRef?: string;
  externalVersion?: string;
  owner?: string;
  approver?: string;
  approvedBy?: string;
  reviewedAt?: string;
  reviewedBy?: string;
  department?: string;
  effectiveDate?: string;
  reviewFrequency?: string;
  nextReviewDate?: string;
  repository?: string;
  location?: string;
  distribution?: string;
  distributionIndividuals?: string;
  retentionPeriod?: string;
  retentionNotes?: string;
  disposition?: string;
  comments?: string;
  sourceContent?: string;
  fileFormat?: 'pdf' | 'image' | 'text' | 'video' | 'audio' | 'office' | 'other' | 'word';
  fileName?: string;
  sourceModified?: boolean;
  submittedAt?: string;
  rejectionReason?: string;
  rejectedAt?: string;
  rejectedBy?: string;
}

export interface DocumentsResponse {
  documents: DocumentRecord[];
  total: number;
}

export interface DocumentResponse {
  document: DocumentRecord;
  reviewComplete?: boolean;
}

export interface CreateDocumentResponse {
  document: DocumentRecord;
}

export interface DeleteDocumentResponse {
  success: boolean;
}
