import { useState, useEffect, useCallback, useMemo } from 'react';
import {
  dashboardModules,
  dashboardStats,
  isoStandards,
} from '../../data/dashboardModules';
import { documentViews, documentPageTitles } from '../../data/sidebarNav';
import {
  getModuleViewId,
  parseModuleViewId,
} from '../../data/moduleVisualizations';
import {
  getDocumentDetailViewId,
  parseDocumentDetailViewId,
} from '../../data/documentNavigation';
import {
  getLiveMeetingViewId,
  parseLiveMeetingViewId,
} from '../../data/liveMeetingNavigation';
import { LiveMeetingJoinView } from '../../features/liveKit/components/LiveMeetingJoinView';
import { DashboardHeaderActions } from '../../features/notifications/components/DashboardHeaderActions';
import type { DashboardNotification } from '../../lib/notifications';
import { DashboardSidebar } from '../../features/dashboard/components/DashboardSidebar';
import { DocumentRegisterView } from '../../features/documents/components/DocumentRegisterView';
import { DocumentArchivesView } from '../../features/documents/components/DocumentArchivesView';
import { DocumentDetailView } from '../../features/documents/components/DocumentDetailView';
import { DASHBOARD_DOCUMENT_DETAIL_HEADER_ID } from '../../features/documents/components/DocumentDetailHeaderPortal';
import { NewDocumentView } from '../../features/documents/components/NewDocumentView';
import { NotificationsView } from '../../features/notifications/components/NotificationsView';
import { NotificationHistoryView } from '../../features/notifications/components/NotificationHistoryView';
import { HomeCharts } from '../../features/dashboard/components/HomeCharts';
import { ModuleCarousel } from '../../features/dashboard/components/ModuleCarousel';
import { useDashboardModules } from '../../features/dashboard/hooks/useDashboardModules';
import { useTeamUsers } from '../../context/TeamUsersContext';
import { ModuleVisualizationView } from '../../features/dashboard/components/ModuleVisualizationView';
import { useAuth } from '../../features/authentication/context/AuthContext';
import { SessionReauthDialog } from '../../features/authentication/components/SessionReauthDialog';
import { FirstLoginLegalDialog } from '../../features/authentication/components/FirstLoginLegalDialog';
import { DashboardLegalView } from '../../features/dashboard/components/DashboardLegalView';
import { api } from '../../lib/api';
import { useDashboardInactivity } from '../../features/authentication/hooks/useDashboardInactivity';
import { useDashboardNavFromUrl } from '../../features/dashboard/hooks/useDashboardNavFromUrl';
import { TeamUsersProvider } from '../../context/TeamUsersContext';
import { ProfileSettingsView } from '../../features/users/components/ProfileSettingsView';
import { DocumentChatsView } from '../../features/chat/components/DocumentChatsView';
import { ChatHeaderSearch } from '../../features/chat/components/ChatHeaderSearch';
import { useChatUnreadBadge } from '../../features/chat/hooks/useChatUnreadBadge';
import './DashboardPage.css';

function DashboardOverview({
  onModuleClick,
  homeDataRefreshKey,
}: {
  onModuleClick: (moduleId: string) => void;
  homeDataRefreshKey: number;
}) {
  const { modules } = useDashboardModules(homeDataRefreshKey);
  const teamUsers = useTeamUsers();

  const stats = useMemo(
    () =>
      dashboardStats.map((stat) =>
        stat.label === 'Active Users'
          ? { ...stat, value: teamUsers.length, change: 'In the system' }
          : stat,
      ),
    [teamUsers.length],
  );

  return (
    <div className="dashboard-ims-page dashboard-ims-page--home">
      <ModuleCarousel modules={modules} onModuleClick={onModuleClick} />

      <div className="stats-grid">
        {stats.map((stat) => (
          <div key={stat.label} className="stat-card">
            <div className="stat-label">{stat.label}</div>
            <div className="stat-value">{stat.value}</div>
            {stat.change && (
              <div className={`stat-change ${stat.trend ?? ''}`}>{stat.change}</div>
            )}
          </div>
        ))}
      </div>

      <HomeCharts refreshKey={homeDataRefreshKey} />

      <div className="iso-section">
        <h2 className="iso-section-title">ISO Compliance Progress</h2>
        <div className="iso-list">
          {isoStandards.map((iso) => (
            <div key={iso.id} className="iso-item">
              <div className="iso-item-info">
                <div className="iso-item-name">{iso.name}</div>
                <div className="iso-item-label">{iso.label}</div>
              </div>
              <div className="iso-progress-bar">
                <div
                  className="iso-progress-fill"
                  style={{ width: `${iso.progress}%` }}
                />
              </div>
              <span
                className={`iso-item-status ${
                  iso.status === 'In Progress'
                    ? 'in-progress'
                    : iso.status === 'Planned'
                      ? 'planned'
                      : 'future'
                }`}
              >
                {iso.status}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export function DashboardPage() {
  const { user, login, lockSession, isSessionLocked, endEntryLoading, updateUser } = useAuth();

  const needsLegalAcceptance = Boolean(
    user && !user.legalPoliciesAcceptedAt && !isSessionLocked,
  );

  useDashboardInactivity(!isSessionLocked, lockSession);
  const { activeNav, setActiveNav } = useDashboardNavFromUrl();
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [sidebarHovered, setSidebarHovered] = useState(false);
  const [documentDetailEdit, setDocumentDetailEdit] = useState(false);
  const [documentDetailBeginRevision, setDocumentDetailBeginRevision] = useState(false);
  const [documentReturnNav, setDocumentReturnNav] = useState('documents');
  const [draftsRefreshKey, setDraftsRefreshKey] = useState(0);
  const [notificationsRefreshKey, setNotificationsRefreshKey] = useState(0);
  const [homeDataRefreshKey, setHomeDataRefreshKey] = useState(0);
  const [historyFilterDocumentId, setHistoryFilterDocumentId] = useState<string | undefined>();
  const [profileReturnNav, setProfileReturnNav] = useState('dashboard');
  const [chatDocumentId, setChatDocumentId] = useState<string | null>(null);
  const [chatSearch, setChatSearch] = useState('');
  const chatUnreadBadge = useChatUnreadBadge(notificationsRefreshKey);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      endEntryLoading();
    }, 150);
    return () => window.clearTimeout(timer);
  }, [endEntryLoading]);

  useEffect(() => {
    const mq = window.matchMedia('(max-width: 1024px)');
    const onChange = () => {
      if (mq.matches) {
        setSidebarOpen(false);
        setSidebarHovered(false);
      }
    };
    onChange();
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    const isDrawer = window.matchMedia('(max-width: 1024px)').matches;
    if (sidebarOpen && isDrawer) {
      const prev = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      return () => {
        document.body.style.overflow = prev;
      };
    }
    return undefined;
  }, [sidebarOpen]);

  const isHome = activeNav === 'dashboard';
  const isNewDocument = activeNav === 'document-register';
  const isMyDrafts = activeNav === 'my-drafts';
  const isDocumentArchives = activeNav === 'document-archives';
  const isDocumentRegisterShell = activeNav === 'documents' || isDocumentArchives || isMyDrafts;
  const isChat = activeNav === 'chat';
  const isNotifications = activeNav === 'notifications';
  const usesImsPageChrome =
    isHome || isNewDocument || isNotifications || isChat || isDocumentRegisterShell;
  const isNotificationHistory = activeNav === 'notification-history';
  const isProfileSettings = activeNav === 'profile-settings';
  const isLegalPrivacy = activeNav === 'legal-privacy';
  const isLegalAccessibility = activeNav === 'legal-accessibility';
  const documentDetailId = parseDocumentDetailViewId(activeNav);
  const isDocumentDetail = documentDetailId !== null;
  const liveMeetingId = parseLiveMeetingViewId(activeNav);
  const isLiveMeetingJoin = liveMeetingId !== null;
  const usesDashboardContentInset = usesImsPageChrome || isDocumentDetail;
  const showDocumentDetailHeader = isDocumentDetail;
  const showDashboardHeader = !isLiveMeetingJoin && !isDocumentDetail;
  const showDashboardHeaderActions = showDashboardHeader;
  const isDocumentView = documentViews.includes(activeNav);
  const moduleId = parseModuleViewId(activeNav);
  const isModuleView = moduleId !== null;
  const activeModule = dashboardModules.find((m) => m.id === moduleId);
  const sidebarActiveNav = isDocumentDetail ? documentReturnNav : activeNav;

  const pageTitle = isLiveMeetingJoin
    ? 'Daros Live'
    : isDocumentDetail
    ? 'Document Review'
    : isProfileSettings
      ? 'Profile Settings'
      : isLegalPrivacy
        ? 'Privacy Policy'
        : isLegalAccessibility
          ? 'Accessibility'
          : isDocumentView || isChat || isNotifications || isNotificationHistory
      ? (documentPageTitles[activeNav] ?? 'Documents')
      : isModuleView && activeModule
        ? activeModule.title
        : isHome
          ? 'Home'
          : 'Dashboard Overview';

  const documentMode = activeNav === 'document-register' ? 'new' : 'register';
  const isSidebarExpanded = sidebarOpen || sidebarHovered;
  const isSidebarCollapsed = !isSidebarExpanded;

  function openDocument(
    id: string,
    options?: { edit?: boolean; beginRevision?: boolean },
    returnNav = activeNav,
  ) {
    setDocumentReturnNav(returnNav);
    setDocumentDetailEdit(Boolean(options?.edit));
    setDocumentDetailBeginRevision(Boolean(options?.beginRevision));
    setActiveNav(getDocumentDetailViewId(id));
  }

  function handleSidebarHoverChange(hovered: boolean) {
    setSidebarHovered(hovered);
  }

  function handleModuleClick(moduleId: string) {
    if (moduleId === 'documents') {
      setActiveNav('documents');
      return;
    }
    setActiveNav(getModuleViewId(moduleId));
  }

  function bumpHomeDataRefresh() {
    setHomeDataRefreshKey((key) => key + 1);
  }

  useEffect(() => {
    if (activeNav === 'dashboard') {
      setHomeDataRefreshKey((key) => key + 1);
    }
  }, [activeNav]);

  function bumpNotificationsRefresh() {
    setNotificationsRefreshKey((key) => key + 1);
  }

  const clearChatDeepLink = useCallback(() => {
    setChatDocumentId(null);
  }, []);

  function handleNavChange(id: string) {
    if (id === 'notification-history') {
      setHistoryFilterDocumentId(undefined);
    }
    if (id !== 'chat') {
      setChatDocumentId(null);
      setChatSearch('');
    }
    setActiveNav(id);
  }

  function handleSettingsClick(settingId: string) {
    if (settingId === 'profile') {
      setProfileReturnNav(activeNav);
      setActiveNav('profile-settings');
    }
  }

  function handleNotificationClick(
    notification: DashboardNotification,
    returnNav: string = 'documents',
  ) {
    if (notification.type === 'document_message' && notification.documentId) {
      setChatDocumentId(notification.documentId);
      setActiveNav('chat');
      bumpNotificationsRefresh();
      return;
    }

    if (
      notification.approvalMeetingId &&
      (notification.type === 'live_meeting_invitation' ||
        notification.type === 'live_meeting_rescheduled' ||
        notification.type === 'live_meeting_ended')
    ) {
      setActiveNav(getLiveMeetingViewId(notification.approvalMeetingId));
      bumpNotificationsRefresh();
      return;
    }

    if (notification.type === 'live_meeting_cancelled' && notification.documentId) {
      openDocument(notification.documentId, undefined, returnNav);
      bumpNotificationsRefresh();
      return;
    }

    if (notification.documentId) {
      openDocument(notification.documentId, undefined, returnNav);
    } else if (returnNav !== 'documents') {
      setActiveNav(returnNav);
    } else {
      setActiveNav('documents');
    }
    bumpNotificationsRefresh();
  }

  return (
    <TeamUsersProvider>
    <SessionReauthDialog
      open={isSessionLocked}
      defaultEmail={user?.email ?? ''}
      onLogin={login}
    />
    <FirstLoginLegalDialog
      open={needsLegalAcceptance}
      onAccept={async () => {
        const { user: updated } = await api.acceptLegalPolicies();
        updateUser(updated);
      }}
    />
    <div
      className={`dashboard-layout ${isSidebarCollapsed ? 'sidebar-collapsed' : ''} ${isChat ? 'dashboard-layout-chat' : ''} ${isSessionLocked ? 'dashboard-layout-session-locked' : ''} ${needsLegalAcceptance ? 'dashboard-layout-legal-pending' : ''} ${usesDashboardContentInset ? 'dashboard-layout-register' : ''}`}
    >
      <DashboardSidebar
        activeNav={sidebarActiveNav}
        onNavChange={handleNavChange}
        isOpen={sidebarOpen}
        isCollapsed={isSidebarCollapsed}
        onClose={() => setSidebarOpen(false)}
        onHoverChange={handleSidebarHoverChange}
        chatUnreadCount={chatUnreadBadge}
      />

      <div className="dashboard-main">
        {showDocumentDetailHeader ? (
          <header
            id={DASHBOARD_DOCUMENT_DETAIL_HEADER_ID}
            className="dashboard-header dashboard-header-document-detail dashboard-header-no-actions"
          />
        ) : null}
        {showDashboardHeader ? (
        <header
          className={`dashboard-header ${isChat ? 'dashboard-header-chat' : ''}`}
        >
          <div className="dashboard-header-left">
            <button
              type="button"
              className="dashboard-menu-btn"
              onClick={() => setSidebarOpen(true)}
              aria-label="Open menu"
            >
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <path d="M4 6h16M4 12h16M4 18h16" />
              </svg>
            </button>
            <h1 className="dashboard-header-title">{pageTitle}</h1>
          </div>

          {isChat ? <ChatHeaderSearch value={chatSearch} onChange={setChatSearch} /> : null}

          {showDashboardHeaderActions ? (
            <div className="dashboard-header-actions">
              <DashboardHeaderActions
                refreshKey={notificationsRefreshKey}
                onNotificationClick={(notification) => handleNotificationClick(notification)}
                onViewAllNotifications={() => setActiveNav('notifications')}
                onNotificationsChange={bumpNotificationsRefresh}
                onSettingsClick={handleSettingsClick}
              />
            </div>
          ) : null}
        </header>
        ) : null}

        <main className={`dashboard-content ${isDocumentView || isDocumentDetail || isChat || isNotifications || isNotificationHistory || isProfileSettings || isLegalPrivacy || isLegalAccessibility || isLiveMeetingJoin ? 'dashboard-content-full' : ''} ${isChat ? 'dashboard-content-chat' : ''} ${usesDashboardContentInset ? 'dashboard-content-register' : ''} ${isHome ? 'dashboard-content-home' : ''}`}>
          {isLiveMeetingJoin && liveMeetingId ? (
            <LiveMeetingJoinView
              meetingId={liveMeetingId}
              onLeave={() => setActiveNav('notifications')}
            />
          ) : isLegalPrivacy ? (
            <DashboardLegalView slug="privacy" />
          ) : isLegalAccessibility ? (
            <DashboardLegalView slug="accessibility" />
          ) : isProfileSettings ? (
            <ProfileSettingsView onBack={() => setActiveNav(profileReturnNav)} />
          ) : isNewDocument ? (
            <NewDocumentView
              onSavedAsDraft={() => {
                setDraftsRefreshKey((key) => key + 1);
                bumpHomeDataRefresh();
                setActiveNav('my-drafts');
              }}
              onSubmittedForApproval={() => {
                setNotificationsRefreshKey((key) => key + 1);
                bumpHomeDataRefresh();
                setActiveNav('documents');
              }}
            />
          ) : isDocumentDetail && documentDetailId ? (
            <DocumentDetailView
              documentId={documentDetailId}
              initialEdit={documentDetailEdit}
              autoBeginRevision={documentDetailBeginRevision}
              onBack={() => {
                setDocumentDetailEdit(false);
                setDocumentDetailBeginRevision(false);
                setActiveNav(documentReturnNav);
              }}
              onApproved={() => {
                setNotificationsRefreshKey((key) => key + 1);
                bumpHomeDataRefresh();
              }}
              onSubmittedForApproval={() => {
                setNotificationsRefreshKey((key) => key + 1);
                bumpHomeDataRefresh();
              }}
              onDeleted={bumpHomeDataRefresh}
              onArchived={() => {
                bumpHomeDataRefresh();
                setNotificationsRefreshKey((key) => key + 1);
                setActiveNav('document-archives');
              }}
            />
          ) : isDocumentArchives ? (
            <DocumentArchivesView
              refreshKey={notificationsRefreshKey}
              onOpenCurrentDocument={(id) => openDocument(id, undefined, 'document-archives')}
            />
          ) : isMyDrafts ? (
            <DocumentRegisterView
              listScope="drafts"
              refreshKey={draftsRefreshKey}
              onNewDocument={() => setActiveNav('document-register')}
              onDocumentClick={(id, options) => openDocument(id, options, 'my-drafts')}
            />
          ) : isChat ? (
            <DocumentChatsView
              refreshKey={notificationsRefreshKey}
              initialDocumentId={chatDocumentId}
              onConversationOpened={clearChatDeepLink}
              search={chatSearch}
            />
          ) : isNotifications ? (
            <NotificationsView
              refreshKey={notificationsRefreshKey}
              onNotificationClick={(notification) => handleNotificationClick(notification, 'notifications')}
              onNotificationsChange={bumpNotificationsRefresh}
            />
          ) : isNotificationHistory ? (
            <NotificationHistoryView
              refreshKey={notificationsRefreshKey}
              filterDocumentId={historyFilterDocumentId}
              onDocumentClick={(id) => openDocument(id, undefined, 'notification-history')}
            />
          ) : isDocumentView ? (
            <DocumentRegisterView
              mode={documentMode}
              refreshKey={notificationsRefreshKey}
              onNewDocument={() => setActiveNav('document-register')}
              onOpenArchives={() => setActiveNav('document-archives')}
              onDocumentClick={(id, options) => openDocument(id, options, 'documents')}
              onSubmittedForApproval={() => {
                setNotificationsRefreshKey((key) => key + 1);
                bumpHomeDataRefresh();
              }}
            />
          ) : isModuleView && moduleId ? (
            <ModuleVisualizationView moduleId={moduleId} />
          ) : (
            <DashboardOverview
              onModuleClick={handleModuleClick}
              homeDataRefreshKey={homeDataRefreshKey}
            />
          )}
        </main>
      </div>
    </div>
    </TeamUsersProvider>
  );
}
