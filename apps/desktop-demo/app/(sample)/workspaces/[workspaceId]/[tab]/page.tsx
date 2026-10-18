import { notFound } from "next/navigation";
import { WorkspacePrototype, type WorkspaceTab } from "../../../../../../web/components/workspace-prototype";
import { workspaces } from "../../../../../../web/modules/demo-data";

export const dynamicParams = false;
const sampleTabs: WorkspaceTab[] = ['overview', 'evidence', 'control', 'assess', 'investigate', 'exports', 'audit', 'settings'];
export function generateStaticParams() {
  return workspaces.flatMap((workspace) => sampleTabs.map((tab) => ({ workspaceId: workspace.id, tab })));
}
export default async function SampleWorkspace({ params }: { params: Promise<{ workspaceId: string; tab: string }> }) {
  const { workspaceId, tab } = await params;
  if (!workspaces.some((workspace) => workspace.id === workspaceId) || !sampleTabs.includes(tab as WorkspaceTab)) notFound();
  return <WorkspacePrototype workspaceId={workspaceId} tab={tab as WorkspaceTab} />;
}
