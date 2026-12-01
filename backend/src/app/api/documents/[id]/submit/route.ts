import { requireAuth, jsonResponse, corsHeaders } from '@/lib/auth';
import { getDocumentById, submitDocumentForApproval } from '@/lib/documents';
import { canAuthUserViewDocument } from '@/lib/documentVisibility';
import { recordDocumentSubmissionSideEffects } from '@/services/documents/documentSubmissionSideEffects';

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

    const document = await submitDocumentForApproval(id, auth.email);
    await recordDocumentSubmissionSideEffects(document, auth);

    return jsonResponse({ document });
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to submit document';
    const status = message.includes('not found') ? 404 : 400;
    return jsonResponse({ error: message }, status);
  }
}