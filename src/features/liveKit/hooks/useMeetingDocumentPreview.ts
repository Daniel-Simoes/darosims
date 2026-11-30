import { useCallback, useEffect, useRef, useState } from 'react';
import { api, fetchDocumentFileBlob } from '../../../lib/api';
import type { DocumentRecord } from '../../../types/documents';

export function useMeetingDocumentPreview(documentId: string | undefined) {
  const [document, setDocument] = useState<DocumentRecord | null>(null);
  const [fileUrl, setFileUrl] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileUrlRef = useRef<string | null>(null);

  const reload = useCallback(async (options?: { silent?: boolean }) => {
    if (!documentId?.trim()) return;

    if (!options?.silent) {
      setLoading(true);
    }
    setError(null);

    try {
      const { document: doc } = await api.getDocument(documentId);
      setDocument(doc);

      if (doc.fileName) {
        const blob = await fetchDocumentFileBlob(documentId);
        if (fileUrlRef.current) {
          URL.revokeObjectURL(fileUrlRef.current);
        }
        const objectUrl = URL.createObjectURL(blob);
        fileUrlRef.current = objectUrl;
        setFileUrl(objectUrl);
      } else {
        if (fileUrlRef.current) {
          URL.revokeObjectURL(fileUrlRef.current);
          fileUrlRef.current = null;
        }
        setFileUrl(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not load document');
    } finally {
      if (!options?.silent) {
        setLoading(false);
      }
    }
  }, [documentId]);

  useEffect(() => {
    if (!documentId?.trim()) return undefined;
    void reload();
    return () => {
      if (fileUrlRef.current) {
        URL.revokeObjectURL(fileUrlRef.current);
        fileUrlRef.current = null;
      }
    };
  }, [documentId, reload]);

  return { document, fileUrl, loading, error, reload };
}