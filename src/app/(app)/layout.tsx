import { ActivityTracker } from "@/components/shell/activity-tracker";
import { AppShell } from "@/components/shell/app-shell";
import { requirePageActor } from "@/server/actor";
import { assistantEnv } from "@/server/env";
import { countUnread } from "@/server/notifications/service";
import { listMyCompanies } from "@/server/workspaces/service";

// The sidebar only. Layouts are not rendered again on navigation, so each page checks access itself.
export default async function AppLayout({ children }: LayoutProps<"/">) {
  const actor = await requirePageActor();
  const companies = await listMyCompanies(actor);
  const unread = await countUnread(actor);

  return (
    <AppShell
      companies={companies}
      isAdmin={actor.role === "ADMIN"}
      unread={unread}
      assistant={Boolean(assistantEnv())}
    >
      <ActivityTracker />
      {children}
    </AppShell>
  );
}
