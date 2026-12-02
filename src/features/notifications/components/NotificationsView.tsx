import { useCallback, useEffect, useMemo, useState } from 'react';
import { api, type DocumentRecord } from '../../../lib/api';
import { ListSearchBar } from '../../../components/common/ListSearchBar';
import { matchesTitleOrCode } from '../../../lib/search/documentSearch';
import {
  formatNotificationDate,
  getNotificationTypeLabel,
  toDashboardNotification,
  type DashboardNotification,
} from '../../../lib/notifications';
import { ConfirmDialog } from '../../../components/dialogs/ConfirmDialog';
import { NotificationListSkeleton } from '../../../components/common/skeletons/DashboardSkeletons';
import { getCachedData } from '../../../lib/data/clientDataCache';
import { runCachedScreenLoad } from '../../../lib/ui/skeletonLoading';

const NOTIFICATIONS_PAGE_CACHE_KEY = 'notifications:page';

type NotificationsPageCache = {
  notifications: DashboardNotification[];
  documents: DocumentRecord[];
};

type NotificationReadFilter = 'all' | 'unread' | 'read';

import './NotificationsView.css';

interface NotificationsViewProps {
  refreshKey?: number;
  onNotificationClick?: (notification: DashboardNotification) => void;
  onNotificationsChange?: () => void;
}

function NotificationTypeIcon({ type }: { type?: DashboardNotification['type'] }) {
  if (type === 'document_approved') {
    return (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
        <path d="M20 6 9 17l-5-5" />
      </svg>
    );
  }

  if (type === 'approval_request' || type === 'review_request') {
    return (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
        <path d="M12 8v4l3 3" />
        <circle cx="12" cy="12" r="9" />
      </svg>
    );
  }

  if (type === 'document_reviewed') {
    return (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
        <path d="M9 11 12 14 22 4" />
        <path d="M21 12v7a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h11" />
      </svg>
    );
  }

  if (type === 'document_rejected') {
    return (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
        <circle cx="12" cy="12" r="9" />
        <path d="M15 9 9 15M9 9l6 6" />
      </svg>
    );
  }

  if (type === 'document_message') {
    return (
      <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
        <path d="M21 15a2 2 0 0 1-2 2H7l-4 4V5a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2z" />
      </svg>
    );
  }

  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75">
      <path d="M15 17h5l-1.4-1.4A2 2 0 0 1 18 14.2V11a6 6 0 1 0-12 0v3.2c0 .5-.2 1-.6 1.4L4 17h5" />
      <path d="M10 20a2 2 0 0 0 4 0" />
    </svg>
  );
}

export function NotificationsView({
  refreshKey = 0,
  onNotificationClick,
  onNotificationsChange,
}: NotificationsViewProps) {
  const cached = getCachedData<NotificationsPageCache>(NOTIFICATIONS_PAGE_CACHE_KEY);
  const [notifications, setNotifications] = useState<DashboardNotification[]>(
    cached?.notifications ?? [],
  );
  const [showSkeleton, setShowSkeleton] = useState(!cached);
  const [error, setError] = useState('');
  const [actionId, setActionId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<DashboardNotification | null>(null);
  const [readFilter, setReadFilter] = useState<NotificationReadFilter>('all');
  const [pendingBulkDelete, setPendingBulkDelete] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  const [documentsById, setDocumentsById] = useState<Map<string, DocumentRecord>>(() =>
    cached ? new Map(cached.documents.map((doc) => [doc.id, doc])) : new Map(),
  );

  const loadNotifications = useCallback(async () => {
    setError('');
    try {
      await runCachedScreenLoad<NotificationsPageCache>({
        cacheKey: NOTIFICATIONS_PAGE_CACHE_KEY,
        fetcher: async () => {
          const [{ notifications: data }, { documents }] = await Promise.all([
            api.getNotifications(),
            api.getDocuments(),
          ]);
          return {
            notifications: data.map(toDashboardNotification),
            documents,
          };
        },
        onData: ({ notifications: nextNotifications, documents }) => {
          setNotifications(nextNotifications);
          setDocumentsById(new Map(documents.map((doc) => [doc.id, doc])));
        },
        setShowSkeleton,
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load notifications');
      setShowSkeleton(false);
    }
  }, []);

  useEffect(() => {
    loadNotifications();
  }, [loadNotifications, refreshKey]);

  async function handleMarkAsRead(notification: DashboardNotification) {
    if (!notification.unread) return;

    setActionId(notification.id);
    try {
      await api.markNotificationRead(notification.id);
      setNotifications((current) =>
        current.map((item) =>
          item.id === notification.id ? { ...item, unread: false } : item,
        ),
      );
      onNotificationsChange?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to mark notification as read');
    } finally {
      setActionId(null);
    }
  }

  async function handleOpen(notification: DashboardNotification) {
    if (notification.unread) {
      await handleMarkAsRead(notification);
    }
    onNotificationClick?.(notification);
  }

  async function handleConfirmDelete() {
    if (!pendingDelete) return;

    const notificationId = pendingDelete.id;
    setPendingDelete(null);
    setActionId(notificationId);

    try {
      await api.deleteNotification(notificationId);
      setNotifications((current) => current.filter((item) => item.id !== notificationId));
      onNotificationsChange?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete notification');
    } finally {
      setActionId(null);
    }
  }

  const notificationsByReadFilter = useMemo(() => {
    if (readFilter === 'unread') {
      return notifications.filter((item) => item.unread);
    }
    if (readFilter === 'read') {
      return notifications.filter((item) => !item.unread);
    }
    return notifications;
  }, [notifications, readFilter]);

  const filteredNotifications = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    if (!query) return notificationsByReadFilter;

    return notificationsByReadFilter.filter((notification) => {
      const linkedDoc = notification.documentId
        ? documentsById.get(notification.documentId)
        : undefined;

      if (linkedDoc && matchesTitleOrCode(searchQuery, linkedDoc)) {
        return true;
      }

      if (notification.title.toLowerCase().includes(query)) return true;
      if (notification.message.toLowerCase().includes(query)) return true;
      return false;
    });
  }, [notificationsByReadFilter, searchQuery, documentsById]);

  const totalCount = notifications.length;
  const unreadCount = notifications.filter((item) => item.unread).length;
  const readCount = totalCount - unreadCount;

  const bulkDeleteCandidates = useMemo(() => {
    if (readFilter === 'unread') {
      return notifications.filter((item) => item.unread);
    }
    if (readFilter === 'read') {
      return notifications.filter((item) => !item.unread);
    }
    return notifications;
  }, [notifications, readFilter]);

  const bulkDeleteLabel =
    readFilter === 'unread'
      ? 'Delete all unread'
      : readFilter === 'read'
        ? 'Delete all read'
        : 'Delete all';

  async function handleConfirmBulkDelete() {
    const ids = bulkDeleteCandidates.map((item) => item.id);
    if (ids.length === 0) {
      setPendingBulkDelete(false);
      return;
    }

    setPendingBulkDelete(false);
    setBulkDeleting(true);
    setError('');

    const failed: string[] = [];
    await Promise.all(
      ids.map(async (id) => {
        try {
          await api.deleteNotification(id);
        } catch {
          failed.push(id);
        }
      }),
    );

    const removeSet = new Set(ids.filter((id) => !failed.includes(id)));
    setNotifications((current) => current.filter((item) => !removeSet.has(item.id)));

    if (failed.length > 0) {
      setError(`Deleted ${removeSet.size} notification(s). ${failed.length} could not be deleted.`);
    } else {
      onNotificationsChange?.();
    }

    setBulkDeleting(false);
  }

  return (
    <div className="notifications-view">
      <div className="notifications-header">
        <ListSearchBar
          value={searchQuery}
          onChange={setSearchQuery}
          className="notifications-search"
        />
        <div className="notifications-toolbar">
          <div className="notifications-filters" role="tablist" aria-label="Notification filters">
            <button
              type="button"
              role="tab"
              className={`notifications-filter-btn${readFilter === 'all' ? ' is-active' : ''}`}
              aria-selected={readFilter === 'all'}
              onClick={() => setReadFilter('all')}
            >
              <strong>{totalCount}</strong> All
            </button>
            <button
              type="button"
              role="tab"
              className={`notifications-filter-btn notifications-filter-btn-unread${
                readFilter === 'unread' ? ' is-active' : ''
              }`}
              aria-selected={readFilter === 'unread'}
              onClick={() => setReadFilter('unread')}
            >
              <strong>{unreadCount}</strong> Unread
            </button>
            <button
              type="button"
              role="tab"
              className={`notifications-filter-btn${readFilter === 'read' ? ' is-active' : ''}`}
              aria-selected={readFilter === 'read'}
              onClick={() => setReadFilter('read')}
            >
              <strong>{readCount}</strong> Read
            </button>
          </div>
          {notifications.length > 0 && bulkDeleteCandidates.length > 0 ? (
            <button
              type="button"
              className="notifications-bulk-delete-btn"
              disabled={bulkDeleting || Boolean(actionId)}
              onClick={() => setPendingBulkDelete(true)}
            >
              {bulkDeleting ? 'Deleting…' : bulkDeleteLabel}
            </button>
          ) : null}
        </div>
      </div>

      {error && <div className="notifications-alert">{error}</div>}

      {showSkeleton ? (
        <div className="notifications-panel">
          <NotificationListSkeleton />
        </div>
      ) : notifications.length === 0 ? (
        <div className="notifications-panel notifications-empty-state">
          <div className="notifications-empty-icon" aria-hidden="true">
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5">
              <path d="M15 17h5l-1.4-1.4A2 2 0 0 1 18 14.2V11a6 6 0 1 0-12 0v3.2c0 .5-.2 1-.6 1.4L4 17h5" />
              <path d="M10 20a2 2 0 0 0 4 0" />
            </svg>
          </div>
          <h2>No notifications yet</h2>
          <p>When documents are submitted, approved, or not approved, updates will appear here.</p>
        </div>
      ) : filteredNotifications.length === 0 ? (
        <div className="notifications-panel notifications-empty-state">
          <h2>
            {searchQuery.trim()
              ? 'No matching notifications'
              : readFilter === 'unread'
                ? 'No unread notifications'
                : readFilter === 'read'
                  ? 'No read notifications'
                  : 'No notifications'}
          </h2>
          <p>
            {searchQuery.trim()
              ? 'Try a different document title or code.'
              : readFilter === 'all'
                ? 'When documents are submitted, approved, or not approved, updates will appear here.'
                : 'Switch to All or another filter to see more.'}
          </p>
        </div>
      ) : (
        <ul className="notifications-panel notifications-list">
          {filteredNotifications.map((notification) => (
            <li
              key={notification.id}
              className={`notifications-card ${notification.unread ? 'unread' : 'read'} type-${notification.type ?? 'default'}`}
            >
              <div className={`notifications-card-icon ${notification.type ?? 'default'}`}>
                <NotificationTypeIcon type={notification.type} />
              </div>

              <div className="notifications-card-body">
                <div className="notifications-card-top">
                  <div className="notifications-card-meta">
                    <span className="notifications-type-label">
                      {getNotificationTypeLabel(notification.type)}
                    </span>
                    {notification.unread ? (
                      <span className="notifications-unread-dot" aria-label="Unread" />
                    ) : null}
                  </div>
                  <time className="notifications-card-time" dateTime={notification.createdAt}>
                    {notification.time}
                  </time>
                </div>

                <h3 className="notifications-card-title">{notification.title}</h3>
                <p className="notifications-card-message">{notification.message}</p>
                <p className="notifications-card-date">{formatNotificationDate(notification.createdAt)}</p>
              </div>

              <div className="notifications-card-actions">
                {notification.documentId ? (
                  <button
                    type="button"
                    className="notifications-action-btn notifications-action-primary"
                    onClick={() => handleOpen(notification)}
                    disabled={actionId === notification.id}
                  >
                    Open
                  </button>
                ) : null}
                {notification.unread ? (
                  <button
                    type="button"
                    className="notifications-action-btn"
                    disabled={actionId === notification.id}
                    onClick={() => handleMarkAsRead(notification)}
                  >
                    {actionId === notification.id ? 'Saving...' : 'Mark read'}
                  </button>
                ) : null}
                <button
                  type="button"
                  className="notifications-action-btn notifications-action-danger"
                  disabled={actionId === notification.id}
                  onClick={() => setPendingDelete(notification)}
                  aria-label={`Delete notification ${notification.title}`}
                >
                  Delete
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      <ConfirmDialog
        open={pendingBulkDelete}
        title={bulkDeleteLabel}
        message={
          bulkDeleteCandidates.length > 0
            ? `Delete ${bulkDeleteCandidates.length} notification${
                bulkDeleteCandidates.length === 1 ? '' : 's'
              }? This cannot be undone.`
            : ''
        }
        confirmLabel="Delete"
        cancelLabel="Cancel"
        onConfirm={handleConfirmBulkDelete}
        onCancel={() => setPendingBulkDelete(false)}
      />

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title="Delete notification"
        message={
          pendingDelete
            ? `Are you sure you want to delete "${pendingDelete.title}"? This action cannot be undone.`
            : ''
        }
        confirmLabel="Delete"
        cancelLabel="Cancel"
        onConfirm={handleConfirmDelete}
        onCancel={() => setPendingDelete(null)}
      />
    </div>
  );
}
