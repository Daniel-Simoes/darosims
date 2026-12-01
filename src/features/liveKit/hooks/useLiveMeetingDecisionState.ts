import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { RoomEvent } from 'livekit-client';
import { useLocalParticipant, useParticipants, useRoomContext } from '@livekit/components-react';
import { approvalMeetingsApi } from '../../../lib/api/approvalMeetings';
import { api } from '../../../lib/api';
import type { ApprovalMeetingRecord, MeetingDecisionRecord } from '../../../types/approvalMeetings';
import { parseLiveKitParticipantMetadata } from '../utils/participantRole';
import {
  LIVE_MEETING_DECISION_TOPIC,
  encodeDecisionBroadcast,
  parseDecisionBroadcast,
} from '../documentViewerSync/decisionSync';
import {
  areAllWorkflowParticipantsPresent,
  buildLiveWorkflowStatusLabel,
  meetingRolesForEmail,
  missingWorkflowParticipantEmails,
} from '../utils/liveMeetingWorkflowUi';
import { useAuth } from '../../authentication/context/AuthContext';
import { normalizeTeamEmail } from '../../../lib/legacyEmails';
import { hasApproverSigned } from '../../../lib/documents/multiApproverWorkflow';
import { hasReviewerSigned } from '../../../lib/documents/multiReviewerWorkflow';

export function useLiveMeetingDecisionState(meetingId: string) {
  const room = useRoomContext();
  const { localParticipant } = useLocalParticipant();
  const participants = useParticipants();
  const { user } = useAuth();
  const livekitRole = parseLiveKitParticipantMetadata(localParticipant?.metadata).role;

  const [meeting, setMeeting] = useState<ApprovalMeetingRecord | null>(null);
  const [decision, setDecision] = useState<MeetingDecisionRecord | null>(null);
  const [loading, setLoading] = useState(true);
  const [actionBusy, setActionBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const broadcastSeq = useRef(0);

  const allParticipantsPresent = useMemo(
    () => areAllWorkflowParticipantsPresent(meeting, participants),
    [meeting, participants],
  );
  const missingParticipantEmails = useMemo(
    () => missingWorkflowParticipantEmails(meeting, participants),
    [meeting, participants],
  );
  const userMeetingRoles = useMemo(
    () => meetingRolesForEmail(meeting, user?.email),
    [meeting, user?.email],
  );
  const role =
    userMeetingRoles.length === 1
      ? userMeetingRoles[0]
      : userMeetingRoles.includes('approver')
        ? 'approver'
        : userMeetingRoles.includes('reviewer')
          ? 'reviewer'
          : userMeetingRoles.includes('author')
            ? 'author'
            : livekitRole;

  const refresh = useCallback(async () => {
    const bundle = await approvalMeetingsApi.getMeeting(meetingId);
    setMeeting(bundle.meeting);
    setDecision(bundle.decision);
    return bundle;
  }, [meetingId]);

  useEffect(() => {
    let active = true;
    setLoading(true);
    void refresh()
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Could not load meeting decisions');
        }
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [refresh]);

  const publishDecisionBroadcast = useCallback(
    (decisionStatus: string) => {
      if (!room?.localParticipant) return;
      broadcastSeq.current += 1;
      const bytes = encodeDecisionBroadcast({
        v: 1,
        type: 'decision',
        meetingId,
        decisionStatus,
        seq: broadcastSeq.current,
      });
      const payload = new Uint8Array(bytes);
      void room.localParticipant.publishData(payload, {
        reliable: true,
        topic: LIVE_MEETING_DECISION_TOPIC,
      });
    },
    [meetingId, room],
  );

  useEffect(() => {
    if (!room) return;
    const onData = (payload: Uint8Array, _participant?: unknown, _kind?: unknown, topic?: string) => {
      if (topic !== LIVE_MEETING_DECISION_TOPIC) return;
      const message = parseDecisionBroadcast(payload);
      if (!message || message.meetingId !== meetingId) return;
      void refresh().catch(() => undefined);
    };
    room.on(RoomEvent.DataReceived, onData);
    return () => {
      room.off(RoomEvent.DataReceived, onData);
    };
  }, [meetingId, refresh, room]);

  const ensureMeetingStarted = useCallback(async () => {
    const bundle = await refresh();
    if (bundle.meeting.status === 'scheduled') {
      const { meeting: started } = await approvalMeetingsApi.startMeeting(meetingId);
      setMeeting(started);
    }
  }, [meetingId, refresh]);

  useEffect(() => {
    void ensureMeetingStarted().catch(() => undefined);
  }, [ensureMeetingStarted]);

  const notifyDocumentUpdated = useCallback((documentId: string) => {
    window.dispatchEvent(
      new CustomEvent('daros:document-workflow-updated', { detail: { documentId } }),
    );
  }, []);

  const runReview = useCallback(async () => {
    setActionBusy(true);
    setError(null);
    try {
      const result = await approvalMeetingsApi.reviewInMeeting(meetingId);
      setMeeting(result.meeting);
      setDecision(result.decision);
      notifyDocumentUpdated(meeting?.documentId ?? result.meeting.documentId);
      publishDecisionBroadcast(result.decision.status);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Review failed');
      throw err;
    } finally {
      setActionBusy(false);
    }
  }, [meetingId, meeting?.documentId, notifyDocumentUpdated, publishDecisionBroadcast]);

  const runApprove = useCallback(async () => {
    setActionBusy(true);
    setError(null);
    try {
      const result = await approvalMeetingsApi.approveInMeeting(meetingId);
      setMeeting(result.meeting);
      setDecision(result.decision);
      notifyDocumentUpdated(result.document?.id ?? result.meeting.documentId);
      publishDecisionBroadcast(result.decision.status);
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Approval failed');
      throw err;
    } finally {
      setActionBusy(false);
    }
  }, [meetingId, notifyDocumentUpdated, publishDecisionBroadcast, refresh]);

  const runReject = useCallback(
    async (reason: string) => {
      setActionBusy(true);
      setError(null);
      try {
        const result = await approvalMeetingsApi.rejectInMeeting(meetingId, reason);
        setMeeting(result.meeting);
        setDecision(result.decision);
        publishDecisionBroadcast(result.decision.status);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Rejection failed');
        throw err;
      } finally {
        setActionBusy(false);
      }
    },
    [meetingId, publishDecisionBroadcast],
  );

  const runRejectReview = useCallback(
    async (reason: string) => {
      if (!meeting) return;
      setActionBusy(true);
      setError(null);
      try {
        await api.rejectDocumentForApproval(meeting.documentId, reason);
        await refresh();
        publishDecisionBroadcast('rejected');
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not reject review');
        throw err;
      } finally {
        setActionBusy(false);
      }
    },
    [meeting, publishDecisionBroadcast, refresh],
  );

  const runFinishCycle = useCallback(async () => {
    setActionBusy(true);
    setError(null);
    try {
      const bundle = await refresh();
      if (bundle.meeting.status === 'in_progress') {
        const result = await approvalMeetingsApi.endMeeting(meetingId);
        setMeeting(result.meeting);
      }
      await refresh();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not finish cycle');
      throw err;
    } finally {
      setActionBusy(false);
    }
  }, [meetingId, refresh]);

  const focusDocumentPane = useCallback(() => {
    const pane = window.document.querySelector('.dl-document-pane');
    if (pane instanceof HTMLElement) {
      pane.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
      pane.focus({ preventScroll: true });
    }
  }, []);

  const meetingLive = meeting?.status === 'in_progress';
  const showWorkflowActions = allParticipantsPresent && meetingLive;

  const userEmail = normalizeTeamEmail(user?.email) ?? user?.email?.trim().toLowerCase();
  const decisionApproverEmail =
    decision?.approverEmail?.trim() ?
      normalizeTeamEmail(decision.approverEmail) ?? decision.approverEmail.trim().toLowerCase()
    : undefined;
  const decisionReviewerEmail =
    decision?.reviewerEmail?.trim() ?
      normalizeTeamEmail(decision.reviewerEmail) ?? decision.reviewerEmail.trim().toLowerCase()
    : undefined;
  const decisionReviewerEmails = (
    decision?.reviewerEmails?.length ? decision.reviewerEmails
    : decisionReviewerEmail ? [decisionReviewerEmail]
    : []
  )
    .map((email) => normalizeTeamEmail(email) ?? email.trim().toLowerCase())
    .filter(Boolean);
  const decisionApproverEmails = (decision?.approverEmails?.length ?
    decision.approverEmails
  : decisionApproverEmail ? [decisionApproverEmail]
  : []
  )
    .map((email) => normalizeTeamEmail(email) ?? email.trim().toLowerCase())
    .filter(Boolean);
  const userAlreadySignedApproval = hasApproverSigned(decision?.approvalSignoffs, userEmail);
  const userAlreadySignedReview = hasReviewerSigned(decision?.reviewSignoffs, userEmail);

  const statusLabel = buildLiveWorkflowStatusLabel({
    loading,
    decision,
    meeting,
    allPresent: allParticipantsPresent,
    missingEmails: missingParticipantEmails,
  });

  const canActAsReviewer =
    userMeetingRoles.includes('reviewer') ||
    livekitRole === 'reviewer' ||
    Boolean(userEmail && decisionReviewerEmails.includes(userEmail));
  const isAssignedMeetingApprover = Boolean(
    userEmail &&
      (decisionApproverEmails.includes(userEmail) ||
        (decisionApproverEmail && userEmail === decisionApproverEmail)),
  );
  const canActAsApprover =
    userMeetingRoles.includes('approver') ||
    livekitRole === 'approver' ||
    isAssignedMeetingApprover;
  const canActAsAuthor = userMeetingRoles.includes('author') || livekitRole === 'author';

  const canApproveReview =
    meetingLive &&
    canActAsReviewer &&
    decision?.status === 'pending' &&
    showWorkflowActions &&
    !userAlreadySignedReview;
  const canRejectReview = canApproveReview;

  const canApproveDocument =
    meetingLive &&
    canActAsApprover &&
    decision?.status === 'reviewed' &&
    !userAlreadySignedApproval;
  const canRejectDocument =
    meetingLive && canActAsApprover && decision?.status === 'reviewed';

  const inLiveWorkflowStep =
    decision?.status === 'pending' || decision?.status === 'reviewed' || decision?.status === 'approved';

  const showAuthorDocument =
    meetingLive &&
    inLiveWorkflowStep &&
    decision?.status !== 'reviewed' &&
    (canActAsAuthor || canActAsReviewer);

  const canFinishCycle =
    meetingLive && canActAsAuthor && decision?.status === 'approved';

  return {
    meeting,
    decision,
    loading,
    actionBusy,
    error,
    statusLabel,
    role,
    allParticipantsPresent,
    missingRoles: missingParticipantEmails,
    canApproveReview,
    canRejectReview,
    canApproveDocument,
    canRejectDocument,
    showAuthorDocument,
    canFinishCycle,
    runReview,
    runApprove,
    runReject,
    runRejectReview,
    runFinishCycle,
    focusDocumentPane,
    refresh,
  };
}