"use client";

import { OrganisationUsage } from "../../../components/organisation-usage";
import { useEffect, useState } from "react";
import {
  MembershipEditor,
  type ManagedMember,
} from "../../../components/membership-editor";
import { PrototypeAction } from "../../../components/prototype-action";
import { usePreviewRole } from "../../../components/preview-role";
import { members, permissionFor, roles } from "../../../modules/demo-data";

export default function Administration() {
  const { role, mode } = usePreviewRole();
  const canManage = permissionFor(role, "manage");
  const profile = roles.find((item) => item.value === role)!;
  const [managedMembers, setManagedMembers] = useState<ManagedMember[]>();
  const [loadError, setLoadError] = useState<string>();

  useEffect(() => {
    if (mode !== "managed") return;
    const controller = new AbortController();
    fetch("/api/v1/organisations/current/users", {
      credentials: "same-origin",
      signal: controller.signal,
    })
      .then(async (response) => {
        const payload = (await response.json()) as {
          data?: { members?: ManagedMember[] };
          error?: { message?: string };
        };
        if (!response.ok || !payload.data?.members) {
          throw new Error(
            payload.error?.message ?? "Organisation users are unavailable",
          );
        }
        setManagedMembers(payload.data.members);
      })
      .catch((error: unknown) => {
        if (error instanceof DOMException && error.name === "AbortError")
          return;
        setLoadError(
          error instanceof Error
            ? error.message
            : "Organisation users are unavailable",
        );
      });
    return () => controller.abort();
  }, [mode]);

  const activeCount = managedMembers?.filter(
    (member) => member.status === "active",
  ).length;
  const disabledCount = managedMembers?.filter(
    (member) => member.status === "disabled",
  ).length;

  return (
    <>
      <div className="page-head">
        <div>
          <div className="eyebrow">Organisation administration</div>
          <h1>People, authority and access</h1>
          <p className="muted">
            Review current memberships, disabled-user states and the
            organisation management boundary.
          </p>
        </div>
        <span className="badge">● {profile.label}</span>
      </div>
      {!canManage && (
        <div className="info-summary" role="status">
          <strong>Read-only view.</strong> Organisation user controls are
          reserved for administrators.
        </div>
      )}
      {loadError && (
        <div className="error-summary" role="alert">
          {loadError}. Retry the page or use the correlation ID from the failed
          request when contacting support.
        </div>
      )}
      <section className="card">
        <div className="section-head">
          <div>
            <div className="eyebrow">{mode === "demo" ? "Example Advisory LLP" : "Your organisation"}</div>
            <h2>Organisation users</h2>
          </div>
          <span>
            {mode === "managed" && managedMembers
              ? `${activeCount} active · ${disabledCount} disabled`
              : "4 active · 1 disabled"}
          </span>
        </div>
        <div className="member-list">
          {mode === "managed" && !managedMembers && !loadError && (
            <p className="muted" role="status">
              Loading authorised memberships…
            </p>
          )}
          {mode === "managed"
            ? managedMembers?.map((member) => (
                <article key={member.user_id}>
                  <span className="avatar">
                    {member.display_name
                      .split(" ")
                      .map((value) => value[0])
                      .join("")}
                  </span>
                  <div>
                    <strong>{member.display_name}</strong>
                    <p>{member.email}</p>
                  </div>
                  <div className="member-controls">
                    <span
                      className={
                        member.status === "disabled"
                          ? "badge badge-risk"
                          : "badge"
                      }
                    >
                      {member.role} · {member.status}
                    </span>
                    <MembershipEditor
                      member={member}
                      enabled={canManage}
                      onSaved={(updated) =>
                        setManagedMembers((current) =>
                          current?.map((item) =>
                            item.user_id === updated.user_id ? updated : item,
                          ),
                        )
                      }
                    />
                  </div>
                </article>
              ))
            : members.map((member) => (
                <article key={member.email}>
                  <span className="avatar">
                    {member.name
                      .split(" ")
                      .map((value) => value[0])
                      .join("")}
                  </span>
                  <div>
                    <strong>{member.name}</strong>
                    <p>{member.email}</p>
                  </div>
                  <div className="member-controls">
                    <span
                      className={
                        member.status === "Disabled"
                          ? "badge badge-risk"
                          : "badge"
                      }
                    >
                      {member.role} · {member.status}
                    </span>
                    {member.status === "Active" && (
                      <PrototypeAction
                        label="Review access"
                        title={`Review ${member.name}'s access`}
                        description="The development preview demonstrates the confirmation pattern. Managed mode writes the membership and audit event transactionally."
                        enabled={canManage}
                        secondary
                      />
                    )}
                  </div>
                </article>
              ))}
        </div>
      </section>
      <OrganisationUsage demo={mode === "demo"} canManage={canManage} />
      <section className="security-note spaced">
        <strong>
          {mode === "managed" ? "Phase 2 enforced:" : "Development mode:"}
        </strong>{" "}
        {mode === "managed"
          ? "identity, active membership and organisation scope are checked server-side; role changes are idempotent and audited in the same transaction."
          : "the role selector is presentation state only and cannot call protected Phase 2 APIs."}
      </section>
    </>
  );
}
