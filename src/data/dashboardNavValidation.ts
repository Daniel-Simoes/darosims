import { dashboardSidebarSections } from './sidebarNav';
import { parseDocumentDetailViewId } from './documentNavigation';
import { parseLiveMeetingViewId } from './liveMeetingNavigation';
import { parseModuleViewId } from './moduleVisualizations';

const EXTRA_DASHBOARD_VIEWS = [
  'profile-settings',
  'legal-privacy',
  'legal-accessibility',
  'notification-history',
] as const;

const SIDEBAR_NAV_IDS = new Set(
  dashboardSidebarSections.flatMap((section) => section.items.map((item) => item.id)),
);

export function isValidDashboardNav(nav: string): boolean {
  const id = nav.trim();
  if (!id) return false;
  if (SIDEBAR_NAV_IDS.has(id)) return true;
  if (EXTRA_DASHBOARD_VIEWS.includes(id as (typeof EXTRA_DASHBOARD_VIEWS)[number])) return true;
  if (parseDocumentDetailViewId(id)) return true;
  if (parseLiveMeetingViewId(id)) return true;
  if (parseModuleViewId(id)) return true;
  return false;
}