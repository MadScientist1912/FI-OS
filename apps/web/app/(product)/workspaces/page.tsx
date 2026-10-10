"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { usePreviewRole } from "../../../components/preview-role";
import { permissionFor, workspaces } from "../../../modules/demo-data";

type ManagedWorkspace = {
  id: string;
  client_name: string;
  client_reference: string;
  reporting_period_end: string;
  status: "draft" | "active" | "archived";
  workspace_role: "lead" | "reviewer" | "auditor";
  source_file_count: number;
  latest_processing_status: string | null;
};

export default function Workspaces() {
  const { role, mode } = usePreviewRole();
  const [managedWorkspaces, setManagedWorkspaces] =
    useState<ManagedWorkspace[]>();
  const [loadError, setLoadError] = useState<string>();

  useEffect(() => {
    if (mode !== "managed") return;
    const controller = new AbortController();
    fetch("/api/v1/workspaces", {
      credentials: "same-origin",
      signal: controller.signal,
    })
      .then(async (response) => {
        const payload = (await response.json()) as {
          data?: { workspaces?: ManagedWorkspace[] };
          error?: { message?: string };
        };
        if (!response.ok || !payload.data?.workspaces) {
          throw new Error(
            payload.error?.message ?? "Client workspaces are unavailable",
          );
        }
        setManagedWorkspaces(payload.data.workspaces);
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError")
          return;
        setLoadError(
          error instanceof Error
            ? error.message
            : "Client workspaces are unavailable",
        );
      });
    return () => controller.abort();
  }, [mode]);

  return (
    <>
      <div className="page-head">
        <div>
          <div className="eyebrow">Client portfolio</div>
          <h1>Client workspaces</h1>
          <p className="muted">
            Access is limited to client engagements with an explicit active
            workspace membership.
          </p>
        </div>
        {permissionFor(role, "create") && (
          <Link className="button" href="/workspaces/new">
            Create workspace
          </Link>
        )}
      </div>
      {loadError && (
        <div className="error-summary" role="alert">
          {loadError}. Retry the page or contact support with the request
          correlation ID.
        </div>
      )}
      <section className="card">
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>Client / period</th>
                <th>Evidence</th>
                <th>Exceptions</th>
                <th>Access</th>
                <th>Status</th>
              </tr>
            </thead>
            <tbody>
              {mode === "managed" && !managedWorkspaces && !loadError && (
                <tr>
                  <td colSpan={5} className="muted">
                    Loading authorised workspaces…
                  </td>
                </tr>
              )}
              {mode === "managed"
                ? managedWorkspaces?.map((row) => (
                    <tr key={row.id}>
                      <td>
                        <Link href={`/workspaces/${row.id}/overview`}>
                          <strong>{row.client_name}</strong>
                        </Link>
                        <br />
                        <span className="muted">
                          {row.client_reference} · period ended{" "}
                          {row.reporting_period_end}
                        </span>
                      </td>
                      <td>
                        {row.source_file_count}
                        {row.latest_processing_status && (
                          <>
                            <br />
                            <span className="muted">
                              Latest: {row.latest_processing_status.replaceAll("_", " ")}
                            </span>
                          </>
                        )}
                      </td>
                      <td className="muted">Not started</td>
                      <td>{row.workspace_role}</td>
                      <td>
                        <span className="badge">● {row.status}</span>
                      </td>
                    </tr>
                  ))
                : workspaces.map((row) => (
                    <tr key={row.id}>
                      <td>
                        <Link href={`/workspaces/${row.id}/overview`}>
                          <strong>{row.clientName}</strong>
                        </Link>
                        <br />
                        <span className="muted">
                          {row.reference} · {row.period}
                        </span>
                      </td>
                      <td>{row.evidence.length}</td>
                      <td>{row.id === "wsp_demo_001" ? 1 : 0}</td>
                      <td>Preview</td>
                      <td>
                        <span
                          className={
                            row.status === "Needs evidence"
                              ? "badge badge-warning"
                              : "badge"
                          }
                        >
                          ◌ {row.status}
                        </span>
                      </td>
                    </tr>
                  ))}
            </tbody>
          </table>
        </div>
      </section>
    </>
  );
}
