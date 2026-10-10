"use client";

import { useId, useState } from "react";
import type {
  MembershipStatus,
  OrganisationRole,
} from "@fio/contracts/identity";
import { Modal } from "./modal";

export type ManagedMember = {
  user_id: string;
  email: string;
  display_name: string;
  role: OrganisationRole;
  status: MembershipStatus;
};

export function MembershipEditor({
  member,
  enabled,
  onSaved,
}: {
  member: ManagedMember;
  enabled: boolean;
  onSaved: (member: ManagedMember) => void;
}) {
  const titleId = useId();
  const [open, setOpen] = useState(false);
  const [role, setRole] = useState(member.role);
  const [status, setStatus] = useState(member.status);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();

  async function save() {
    setPending(true);
    setError(undefined);
    try {
      const response = await fetch(
        `/api/v1/organisations/current/users/${encodeURIComponent(member.user_id)}`,
        {
          method: "PATCH",
          credentials: "same-origin",
          headers: {
            "content-type": "application/json",
            "idempotency-key": `membership_${crypto.randomUUID()}`,
          },
          body: JSON.stringify({ role, status }),
        },
      );
      const payload = (await response.json()) as {
        data?: {
          membership?: Pick<ManagedMember, "user_id" | "role" | "status">;
        };
        error?: { message?: string };
      };
      if (!response.ok || !payload.data?.membership) {
        throw new Error(
          payload.error?.message ?? "The access change could not be saved",
        );
      }
      onSaved({ ...member, ...payload.data.membership });
      setOpen(false);
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "The change failed");
    } finally {
      setPending(false);
    }
  }

  return (
    <>
      <button
        className="button button-secondary"
        type="button"
        disabled={!enabled}
        title={enabled ? undefined : "Administrator permission required"}
        onClick={() => setOpen(true)}
      >
        Review access
      </button>
      {open && (
        <Modal labelledBy={titleId} onClose={() => setOpen(false)}>
          <div className="eyebrow">Confirm access change</div>
          <h2 id={titleId}>{member.display_name}</h2>
          <p className="muted">{member.email}</p>
          <div className="form-stack">
            <label>
              Organisation role
              <select
                value={role}
                onChange={(event) =>
                  setRole(event.target.value as OrganisationRole)
                }
              >
                <option value="admin">Organisation Admin</option>
                <option value="lead">Engagement Lead</option>
                <option value="reviewer">Reviewer</option>
                <option value="auditor">Read-only Auditor</option>
              </select>
            </label>
            <label>
              Membership status
              <select
                value={status}
                onChange={(event) =>
                  setStatus(event.target.value as MembershipStatus)
                }
              >
                <option value="active">Active</option>
                <option value="disabled">Disabled</option>
              </select>
            </label>
          </div>
          {error && (
            <p className="error-summary" role="alert">
              {error}
            </p>
          )}
          <p className="security-note">
            The server rechecks administrator authority and tenant scope. A
            successful change and its safe metadata are committed with one
            append-only audit event.
          </p>
          <div className="form-actions spaced">
            <button
              className="button button-secondary"
              type="button"
              onClick={() => setOpen(false)}
              disabled={pending}
            >
              Cancel
            </button>
            <button
              className="button"
              type="button"
              onClick={save}
              disabled={pending}
            >
              {pending ? "Saving…" : "Confirm access change"}
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
