"use client";

import Link from "next/link";
import { usePreviewRole } from "../../../components/preview-role";
import { permissionFor, roles } from "../../../modules/demo-data";

export default function Dashboard() {
  const { role } = usePreviewRole();
  const profile = roles.find((item) => item.value === role)!;
  return (
    <>
      <div className="page-head">
        <div>
          <div className="eyebrow">Practice portfolio</div>
          <h1>Your review portfolio</h1>
          <p className="muted">
            A role-aware view of the work needing evidence, judgement or
            approval.
          </p>
        </div>
        {permissionFor(role, "create") && (
          <Link className="button" href="/workspaces/new">
            Create client workspace
          </Link>
        )}
      </div>
      <section className="metrics" aria-label="Portfolio summary">
        {[
          ["Client workspaces", 2],
          ["Evidence accepted", "3 / 4"],
          ["Open exceptions", 1],
          ["Pending approvals", role === "lead" ? 1 : 0],
        ].map(([label, value]) => (
          <div className="card" key={label}>
            <span className="muted">{label}</span>
            <div className="metric">{value}</div>
            <span className="trend">Synthetic preview state</span>
          </div>
        ))}
      </section>
      <div className="columns">
        <section className="card">
          <div className="section-head">
            <div>
              <div className="eyebrow">Attention queue</div>
              <h2>Work requiring judgement</h2>
            </div>
            <span className="badge badge-risk">● 1 high priority</span>
          </div>
          <div className="table-wrap">
            <table className="attention-table">
              <thead>
                <tr>
                  <th>Client</th>
                  <th>Issue</th>
                  <th>Status</th>
                  <th>Next action</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <td data-label="Client">
                    <Link href="/workspaces/wsp_demo_001/control">
                      <strong>Synthetic Trading Ltd</strong>
                    </Link>
                    <br />
                    <span className="muted">DEMO-001</span>
                  </td>
                  <td data-label="Issue">Supplier bank-detail change</td>
                  <td data-label="Status">
                    <span className="badge badge-risk">
                      High · under review
                    </span>
                  </td>
                  <td data-label="Next action">
                    <Link href="/workspaces/wsp_demo_001/control">
                      Review control →
                    </Link>
                  </td>
                </tr>
                <tr>
                  <td data-label="Client">
                    <Link href="/workspaces/wsp_demo_002/overview">
                      <strong>Northstar Retail Ltd</strong>
                    </Link>
                    <br />
                    <span className="muted">DEMO-002</span>
                  </td>
                  <td data-label="Issue">Approved bank export missing</td>
                  <td data-label="Status">
                    <span className="badge badge-warning">Needs evidence</span>
                  </td>
                  <td data-label="Next action">
                    <Link href="/workspaces/wsp_demo_002/evidence">
                      Open evidence →
                    </Link>
                  </td>
                </tr>
              </tbody>
            </table>
          </div>
        </section>
        <aside className="card">
          <div className="eyebrow">Your authority</div>
          <h2>{profile.label}</h2>
          <p className="muted">
            The preview changes available controls to demonstrate the intended
            permission model.
          </p>
          <ul className="clean-list">
            <li>
              {permissionFor(role, "review")
                ? "Review evidence and exceptions"
                : "View approved records only"}
            </li>
            <li>
              {permissionFor(role, "approve")
                ? "Approve assessment and case outcomes"
                : "Final approval unavailable"}
            </li>
            <li>
              {permissionFor(role, "manage")
                ? "Manage organisation users"
                : "User administration unavailable"}
            </li>
          </ul>
        </aside>
      </div>
      <section className="prototype-note">
        <strong>Interface prototype</strong>
        <span>
          Numbers and records are fixed synthetic examples. Actions update the
          current browser view only.
        </span>
      </section>
    </>
  );
}
