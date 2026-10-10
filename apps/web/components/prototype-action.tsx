"use client";

import { useState } from "react";
import { Modal } from "./modal";

export function PrototypeAction({
  label,
  title,
  description,
  enabled = true,
  secondary = false,
}: {
  label: string;
  title: string;
  description: string;
  enabled?: boolean;
  secondary?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [complete, setComplete] = useState(false);
  return (
    <>
      <button
        className={secondary ? "button button-secondary" : "button"}
        type="button"
        disabled={!enabled}
        title={enabled ? undefined : "Unavailable for this preview role"}
        onClick={() => setOpen(true)}
      >
        {complete ? "Recorded in preview ✓" : label}
      </button>
      {open && (
        <Modal labelledBy="dialog-title" onClose={() => setOpen(false)}>
          <div className="eyebrow">Confirm reviewer action</div>
          <h2 id="dialog-title">{title}</h2>
          <p>{description}</p>
          <label>
            Reviewer rationale
            <textarea defaultValue="Reviewed against the linked synthetic evidence and documented control criteria." />
          </label>
          <p className="security-note">
            <strong>Development preview:</strong> confirming changes this
            browser view only. No record is written.
          </p>
          <div className="form-actions">
            <button
              className="button button-secondary"
              type="button"
              onClick={() => setOpen(false)}
            >
              Cancel
            </button>
            <button
              className="button"
              type="button"
              onClick={() => {
                setComplete(true);
                setOpen(false);
              }}
            >
              Confirm preview action
            </button>
          </div>
        </Modal>
      )}
    </>
  );
}
