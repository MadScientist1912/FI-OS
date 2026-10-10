"use client";

import { useRouter } from "next/navigation";
import { FormEvent, useState } from "react";
import { roles, type PreviewRole } from "../modules/demo-data";

export function RolePreviewLogin() {
  const router = useRouter();
  const [role, setRole] = useState<PreviewRole>("lead");
  const [pending, setPending] = useState(false);

  function enterPreview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setPending(true);
    window.sessionStorage.setItem("fio-preview-role", role);
    window.setTimeout(() => router.push("/dashboard"), 350);
  }

  return (
    <>
      <div className="eyebrow">Development access · synthetic data only</div>
      <h1>Choose your product view</h1>
      <p className="muted">
        Explore the same synthetic engagement through four responsibility
        levels. Production access uses the managed identity flow.
      </p>
      <form onSubmit={enterPreview} className="form-stack">
        <fieldset className="role-options">
          <legend className="sr-only">Preview role</legend>
          {roles.map((item) => (
            <label
              className={
                role === item.value ? "role-option selected" : "role-option"
              }
              key={item.value}
            >
              <input
                type="radio"
                name="role"
                value={item.value}
                checked={role === item.value}
                onChange={() => setRole(item.value)}
              />
              <span>
                <strong>{item.label}</strong>
                <small>{item.description}</small>
              </span>
            </label>
          ))}
        </fieldset>
        <button className="button" type="submit" disabled={pending}>
          {pending ? "Preparing workspace…" : "Enter product preview →"}
        </button>
      </form>
      <p className="security-note">
        <strong>Development boundary:</strong> this selector changes interface
        presentation only. It cannot authenticate to Phase 2 APIs or bypass
        database tenant policies.
      </p>
    </>
  );
}
