import { requireAuth, jsonResponse, corsHeaders } from '@/lib/auth';
import { getDocumentById } from '@/lib/documents';
import { resolveAllDesignatedApproverEmails } from '@/lib/documentApproval';
import { createDocumentEvent } from '@/lib/documentEvents';
import { createNotification } from '@/lib/notifications';
import { canAuthUserViewDocument } from '@/lib/documentVisibility';
import { normalizeTeamEmail } from '@/lib/legacyEmails';
import {
  isSelfServiceDocumentWorkflow,
  normalizedUserEmail,
  shouldNotifyUser,
} from '@/lib/documentWorkflowNotifications';
import { recordReviewSignoff } from '@/services/documents/recordReviewSignoff';

export async function OPTIONS() {
  return new Response(null, { status: 204, headers: corsHeaders() });
}

export async function POST(
  request: Request,
  { params }: { params: Promise<{ id: string }> },
) {
  const auth = await requireAuth(request);
  if (auth instanceof Response) return auth;

  const { id } = await params;
  if (!id?.trim()) {
    return jsonResponse({ error: 'Document id is required' }, 400);
  }

  try {
    const existing = await getDocumentById(id);
    if (!existing) {
      return jsonResponse({ error: 'Document not found' }, 404);
    }
    if (!(await canAuthUserViewDocument(auth, existing))) {
      return jsonResponse({ error: 'Document not found' }, 404);
    }

    const { document, reviewComplete } = await recordReviewSignoff(id, auth);

    if (reviewComplete) {
      const approverEmails = (await resolveAllDesignatedApproverEmails(document)).map(
        (email) => normalizeTeamEmail(email) ?? email,
      );

      await createDocumentEvent({
        documentId: document.id,
        type: 'reviewed',
        actorEmail: auth.email,
        actorName: auth.name,
        metadata: approverEmails[0] ? { recipientEmail: approverEmails[0] } : undefined,
      });

      const selfService = await isSelfServiceDocumentWorkflow(document);

      for (const approverEmail of approverEmails) {
        if (!approverEmail || selfService || !shouldNotifyUser(approverEmail, auth.email)) continue;
        await createNotification({
          recipientEmail: approverEmail,
          documentId: document.id,
          type: 'approval_request',
          title: 'Document ready for approval',
          actorName: auth.name,
          message: `${auth.name} reviewed "${document.title}" and sent it to you for final approval.`,
        });
      }

      const creatorEmail = normalizedUserEmail(document.createdBy);
      if (
        creatorEmail &&
        !selfService &&
        shouldNotifyUser(creatorEmail, auth.email)
      ) {
        await createNotification({
          recipientEmail: creatorEmail,
          documentId: document.id,
          type: 'document_reviewed',
          title: 'Document reviewed',
          actorName: auth.name,
          message: `${auth.name} reviewed your document "${document.title}" and sent it for final approval.`,
        });
      }
    } else {
      await createDocumentEvent({
        documentId: document.id,
        type: 'reviewed',
        actorEmail: auth.email,
        actorName: auth.name,
        metadata: { partial: 'true' },
      });
    }

    return jsonResponse({ document, reviewComplete });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to review document';
    const status =
      message.includes('not found') ? 404
      : message.includes('Only the assigned') || message.includes('already recorded') ? 403
      : 400;
    return jsonResponse({ error: message }, status);
  }
}