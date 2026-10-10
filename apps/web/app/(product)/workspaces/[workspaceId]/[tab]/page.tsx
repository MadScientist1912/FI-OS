import { notFound } from "next/navigation";
import { requireCloudWorkspace } from "@fio/cloud/repository";
import {
  WorkspacePrototype,
  type WorkspaceTab,
} from "../../../../../components/workspace-prototype";
import type { ManagedWorkspaceRecord } from "../../../../../components/workspace-settings";
import { workspaces } from "../../../../../modules/demo-data";
import { requireCurrentPrincipal } from "../../../../../modules/auth/access";
import { isManagedAuthEnabled } from "../../../../../modules/auth/firebase-config";

const validTabs: WorkspaceTab[] = [
  "overview",
  "evidence",
  "control",
  "assess",
  "investigate",
  "exports",
  "audit",
  "settings",
];

export default async function WorkspacePage({
  params,
}: {
  params: Promise<{ workspaceId: string; tab: string }>;
}) {
  const { workspaceId, tab } = await params;
  if (!validTabs.includes(tab as WorkspaceTab)) notFound();

  let workspaceRecord: ManagedWorkspaceRecord | undefined;
  if (isManagedAuthEnabled()) {
    try {
      const principal = await requireCurrentPrincipal();
      const workspace = await requireCloudWorkspace(
        principal,
        workspaceId,
        tab === "audit"
          ? "audit.read"
          : tab === "exports"
            ? "export.read"
            : tab === "evidence"
              ? "evidence.read"
              : "workspace.read",
      );
      workspaceRecord = {
        id: workspace.id,
        reference: workspace.client_reference,
        clientName: workspace.client_name,
        owner: workspace.owner_display_name,
        period: workspace.reporting_period_end,
        retention: workspace.retention_policy_code.replaceAll("_", " "),
        status: workspace.status,
        version: workspace.version,
        workspaceRole: workspace.workspace_role,
        currentUserId: principal.userId,
        sourceFileCount: workspace.source_file_count,
        openProcessingJobCount: workspace.open_processing_job_count,
        evidenceItemCount: workspace.evidence_item_count,
        unreviewedEvidenceCount: workspace.unreviewed_evidence_count,
      };
    } catch {
      notFound();
    }
  } else if (!workspaces.some((item) => item.id === workspaceId)) {
    notFound();
  }
  return (
    <WorkspacePrototype
      workspaceId={workspaceId}
      tab={tab as WorkspaceTab}
      workspaceRecord={workspaceRecord}
    />
  );
}
