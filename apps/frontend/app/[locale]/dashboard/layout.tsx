import Footer from "@/components/Footer";
import Nav from "@/components/Nav";
import DashboardTabs from "@/components/dashboard/DashboardTabs";

/**
 * The shell every dashboard view shares: the app nav, the four tabs, and the
 * footer. The views themselves render only their own content, so the tab bar
 * cannot disagree with itself between routes and switching views does not
 * remount the chrome.
 *
 * The bottom padding is the phone tab bar's: it is `position: fixed`, so
 * without it the last row of a table and the footer's links would sit under
 * the bar and could not be tapped. Above sm the bar is not rendered and the
 * padding goes with it.
 */
export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="rr-shell pb-[calc(4rem+env(safe-area-inset-bottom))] sm:pb-0">
      <Nav variant="app" />
      <DashboardTabs />
      {children}
      <Footer variant="app" />
    </div>
  );
}
