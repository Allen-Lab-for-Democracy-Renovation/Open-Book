"use client";

import { useEffect, useState } from "react";
import HelpBox from "@/components/admin/HelpBox";
import type { PersonSummary } from "@/lib/people";

interface Town {
  id: string;
  allowedDomains: string;
}

const STATUS: Record<PersonSummary["status"], { label: string; className: string; help: string }> = {
  pending: {
    label: "Pending",
    className: "bg-amber-50 text-amber-800 border-amber-200",
    help: "Added; signs in with their email and setup code",
  },
  reset: {
    label: "Password reset",
    className: "bg-amber-50 text-amber-800 border-amber-200",
    help: "Chooses a new password with their reset code",
  },
  active: {
    label: "On platform",
    className: "bg-emerald-50 text-emerald-800 border-emerald-200",
    help: "Has signed in and set up their account",
  },
};

export default function UsersPage() {
  const [people, setPeople] = useState<PersonSummary[]>([]);
  const [currentUserId, setCurrentUserId] = useState("");
  const [town, setTown] = useState<Town | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [issuedCode, setIssuedCode] = useState<IssuedCode | null>(null);
  const [copied, setCopied] = useState(false);

  const [email, setEmail] = useState("");
  const [role, setRole] = useState<"staff" | "admin">("staff");
  const [department, setDepartment] = useState("");
  const [adding, setAdding] = useState(false);

  const [editingDomains, setEditingDomains] = useState(false);
  const [domains, setDomains] = useState("");
  const [savingDomains, setSavingDomains] = useState(false);

  async function load() {
    try {
      const [peopleRes, townsRes] = await Promise.all([fetch("/api/people"), fetch("/api/towns")]);
      if (peopleRes.ok) {
        const data = await peopleRes.json();
        setPeople(data.people);
        setCurrentUserId(data.currentUserId);
      }
      const towns = await townsRes.json();
      if (towns.length > 0) {
        setTown(towns[0]);
        setDomains(towns[0].allowedDomains || "");
      }
    } catch {
      setError("Couldn't load the list. Refresh to try again.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  const notify = (message: string) => {
    setError("");
    setSuccess(message);
    setTimeout(() => setSuccess(""), 5000);
  };

  const showCode = (person: { email: string }, code: string, reset: boolean) => {
    setCopied(false);
    setIssuedCode({ email: person.email, code, reset });
  };

  async function act(key: string, request: () => Promise<Response>, done: (data: Record<string, unknown>) => void) {
    setBusy(key);
    setError("");
    setSuccess("");
    setIssuedCode(null);
    try {
      const res = await request();
      const data = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(data.error || "Something went wrong.");
        return;
      }
      done(data);
    } catch {
      setError("Something went wrong.");
    } finally {
      setBusy(null);
    }
  }

  const addPerson = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdding(true);
    await act(
      "add",
      () =>
        fetch("/api/people", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ email, role, department: role === "staff" ? department : undefined }),
        }),
      async (data) => {
        await load();
        showCode(data.person as PersonSummary, data.setupCode as string, false);
        setEmail("");
        setDepartment("");
      }
    );
    setAdding(false);
  };

  /** Reset password (for someone on platform) or a replacement code (for
   *  someone pending). Either way the admin gets a new code to pass on. */
  const issueCode = (person: PersonSummary) => {
    const active = person.status === "active";
    if (
      active &&
      !confirm(
        `Reset the password for ${person.name || person.email}? They'll be signed out right away and will need the reset code you get next to choose a new password.`
      )
    )
      return;
    act(
      person.id,
      () => fetch(`/api/people/${person.role}/${person.id}/reset`, { method: "POST" }),
      async (data) => {
        await load();
        showCode(person, data.setupCode as string, person.status !== "pending");
      }
    );
  };

  const copyCode = async () => {
    if (!issuedCode) return;
    try {
      await navigator.clipboard.writeText(issuedCode.code);
      setCopied(true);
    } catch {
      // The code is on screen to copy by hand.
    }
  };

  const remove = (person: PersonSummary) => {
    const self = person.id === currentUserId && person.role === "admin";
    const message = self
      ? "Remove yourself? You'll be signed out and lose access unless another admin adds you again."
      : `Remove ${person.name || person.email}? They'll lose access to OpenBook.${
          person.role === "staff" ? " Capital requests they submitted stay on record." : ""
        }`;
    if (!confirm(message)) return;
    act(
      person.id,
      () => fetch(`/api/people/${person.role}/${person.id}`, { method: "DELETE" }),
      async (data) => {
        if (data.self) {
          window.location.assign("/login");
          return;
        }
        await load();
        notify(`Removed ${person.email}.`);
      }
    );
  };

  const saveDomains = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!town) return;
    setSavingDomains(true);
    await act(
      "domains",
      () =>
        fetch(`/api/towns/${town.id}`, {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ allowedDomains: domains.trim() }),
        }),
      (updated) => {
        setTown(updated as unknown as Town);
        setEditingDomains(false);
        notify("Allowed email domains updated.");
      }
    );
    setSavingDomains(false);
  };

  const domainList = town?.allowedDomains
    ? town.allowedDomains.split(",").map((d) => d.trim()).filter(Boolean)
    : [];
  const pendingCount = people.filter((p) => p.status !== "active").length;
  const activeAdmins = people.filter((p) => p.role === "admin" && p.status === "active").length;

  const describe = (person: PersonSummary): PersonView => ({
    self: person.role === "admin" && person.id === currentUserId,
    lastActiveAdmin: person.role === "admin" && person.status === "active" && activeAdmins <= 1,
    label: person.name || person.email,
  });

  if (loading) return <p className="text-gray-500">Loading...</p>;

  return (
    <div className="space-y-8">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Users</h1>
        <p className="text-gray-500 mt-1">
          {people.length} {people.length === 1 ? "person" : "people"}
          {pendingCount > 0 && `, ${pendingCount} waiting to sign in`}
        </p>
      </div>

      <HelpBox variant="info">
        <p>
          Add the email of anyone who should use OpenBook, as an <strong>admin</strong> (manages
          the portal) or <strong>staff</strong> (submits capital requests). Then tell them to sign
          in at this site with that email: the first time, they choose their name and password,
          and they show as <strong>On platform</strong> here.
        </p>
        <p className="mt-2">
          Each time you add someone or reset their password, OpenBook gives you a one-time{" "}
          <strong>code</strong>. Pass it on yourself (in person, by phone or by message); they
          need it, along with their email, to choose a password. Codes work once and expire
          after 7 days.
        </p>
      </HelpBox>

      {error && (
        <p className="text-sm text-red-600" role="alert">
          {error}
        </p>
      )}
      {success && (
        <p className="text-sm text-emerald-700" role="status">
          {success}
        </p>
      )}
      {issuedCode && (
        <div role="status" className="bg-emerald-50 border border-emerald-200 rounded-lg p-4 space-y-3">
          <p className="text-sm text-emerald-950">
            {issuedCode.reset ? "Password reset for " : "Added "}
            <strong className="break-words">{issuedCode.email}</strong>. Give them this{" "}
            {issuedCode.reset ? "reset" : "setup"} code:
          </p>
          <div className="flex flex-wrap items-center gap-3">
            <code className="text-2xl font-mono font-semibold tracking-widest bg-white border border-emerald-200 rounded-md px-4 py-2">
              {issuedCode.code}
            </code>
            <button
              type="button"
              onClick={copyCode}
              className="px-3 py-2 bg-white border border-gray-300 rounded-md text-sm font-medium hover:bg-gray-50"
            >
              {copied ? "Copied" : "Copy code"}
            </button>
          </div>
          <p className="text-xs text-emerald-900">
            They go to this site&apos;s <strong>/login</strong> page, enter their email, then this
            code. It works once and expires in 7 days. You won&apos;t see it again; if it&apos;s
            lost, create a new one from the list below.
          </p>
          <button
            type="button"
            onClick={() => setIssuedCode(null)}
            className="text-xs text-emerald-900 underline"
          >
            Done
          </button>
        </div>
      )}

      <form onSubmit={addPerson} className="bg-white border border-gray-200 rounded-lg p-4 space-y-3">
        <h2 className="text-sm font-semibold">Add a person</h2>
        <div className="flex flex-col sm:flex-row gap-3">
          <div className="flex-1">
            <label htmlFor="add-email" className="sr-only">
              Email
            </label>
            <input
              id="add-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="name@yourtown.gov"
              className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              required
            />
          </div>
          <div>
            <label htmlFor="add-role" className="sr-only">
              Role
            </label>
            <select
              id="add-role"
              value={role}
              onChange={(e) => setRole(e.target.value as "staff" | "admin")}
              className="w-full sm:w-auto px-3 py-2 border border-gray-300 rounded-md text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
            >
              <option value="staff">Staff</option>
              <option value="admin">Admin</option>
            </select>
          </div>
        </div>
        {role === "staff" && (
          <div>
            <label htmlFor="add-dept" className="sr-only">
              Department (optional)
            </label>
            <input
              id="add-dept"
              type="text"
              value={department}
              onChange={(e) => setDepartment(e.target.value)}
              placeholder="Department (optional), e.g. Public Works"
              className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
          </div>
        )}
        <button
          type="submit"
          disabled={adding}
          className="px-4 py-2 bg-gray-900 text-white rounded-md text-sm font-medium hover:bg-gray-800 disabled:opacity-50 transition-colors"
        >
          {adding ? "Adding..." : "Add to list"}
        </button>
      </form>

      <section aria-labelledby="people-heading">
        <h2 id="people-heading" className="text-sm font-semibold text-gray-700 mb-3">
          People
        </h2>

        {/* Phones: one card per person. */}
        <ul className="sm:hidden space-y-2">
          {people.map((person) => {
            const view = describe(person);
            return (
              <li key={`${person.role}-${person.id}`} className="bg-white border border-gray-200 rounded-lg p-4">
                <div className="flex items-start justify-between gap-3">
                  <PersonName person={person} self={view.self} />
                  <StatusBadge person={person} />
                </div>
                <p className="text-xs text-gray-500 mt-2">
                  {person.role === "admin" ? "Admin" : "Staff"} · Added{" "}
                  {new Date(person.createdAt).toLocaleDateString()}
                </p>
                <div className="flex gap-4 mt-3 text-sm">
                  <PersonActions view={view} person={person} busy={busy} onReset={issueCode} onRemove={remove} />
                </div>
              </li>
            );
          })}
        </ul>

        {/* Wider screens: a table. "relative" keeps screen-reader-only text
            inside the scroll area so it can't widen the page. */}
        <div className="hidden sm:block relative bg-white border border-gray-200 rounded-lg overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-gray-200 bg-gray-50 text-left">
                <th scope="col" className="px-4 py-3 font-medium text-gray-600">Person</th>
                <th scope="col" className="px-4 py-3 font-medium text-gray-600">Role</th>
                <th scope="col" className="px-4 py-3 font-medium text-gray-600">Status</th>
                <th scope="col" className="px-4 py-3 font-medium text-gray-600">Added</th>
                <th scope="col" className="px-4 py-3 font-medium text-gray-600 text-right">
                  <span className="sr-only">Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {people.map((person) => {
                const view = describe(person);
                return (
                  <tr key={`${person.role}-${person.id}`} className="border-b border-gray-100 last:border-0">
                    <td className="px-4 py-3">
                      <PersonName person={person} self={view.self} />
                    </td>
                    <td className="px-4 py-3 text-gray-700">{person.role === "admin" ? "Admin" : "Staff"}</td>
                    <td className="px-4 py-3">
                      <StatusBadge person={person} />
                    </td>
                    <td className="px-4 py-3 text-gray-500 whitespace-nowrap">
                      {new Date(person.createdAt).toLocaleDateString()}
                    </td>
                    <td className="px-4 py-3 text-right whitespace-nowrap space-x-3">
                      <PersonActions view={view} person={person} busy={busy} onReset={issueCode} onRemove={remove} />
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="text-xs text-gray-500 mt-2">
          Leaving the role? Add your replacement as an admin, wait until they&apos;re On platform,
          then remove yourself.
        </p>
      </section>

      <section aria-labelledby="domains-heading">
        <div className="flex items-center justify-between mb-3">
          <h2 id="domains-heading" className="text-sm font-semibold text-gray-700">
            Allowed email domains
          </h2>
          <button onClick={() => setEditingDomains(!editingDomains)} className="text-sm text-blue-600 hover:text-blue-800">
            {editingDomains ? "Cancel" : "Edit"}
          </button>
        </div>
        {editingDomains ? (
          <form onSubmit={saveDomains} className="bg-white border border-gray-200 rounded-lg p-4 space-y-3">
            <div>
              <label htmlFor="domains" className="block text-sm font-medium text-gray-700 mb-1">
                Allowed domains (comma-separated)
              </label>
              <input
                id="domains"
                type="text"
                value={domains}
                onChange={(e) => setDomains(e.target.value)}
                placeholder="e.g., yourtown.gov, town.sutton.ma.us"
                aria-describedby="domains-help"
                className="w-full px-3 py-2 border border-gray-300 rounded-md text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
              />
              <p id="domains-help" className="text-xs text-gray-500 mt-1">
                Only emails from these domains can be added. Leave blank to allow any email.
              </p>
            </div>
            <button
              type="submit"
              disabled={savingDomains}
              className="px-4 py-2 bg-gray-900 text-white rounded-md text-sm font-medium hover:bg-gray-800 disabled:opacity-50 transition-colors"
            >
              {savingDomains ? "Saving..." : "Save domains"}
            </button>
          </form>
        ) : (
          <div className="bg-gray-50 rounded-lg p-4">
            {domainList.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {domainList.map((d) => (
                  <span key={d} className="inline-block px-2.5 py-1 bg-white border border-gray-200 rounded-md text-sm text-gray-700">
                    @{d}
                  </span>
                ))}
              </div>
            ) : (
              <p className="text-sm text-gray-500">No restrictions: any email can be added.</p>
            )}
          </div>
        )}
      </section>
    </div>
  );
}

interface IssuedCode {
  email: string;
  code: string;
  reset: boolean;
}

interface PersonView {
  self: boolean;
  lastActiveAdmin: boolean;
  label: string;
}

function PersonName({ person, self }: { person: PersonSummary; self: boolean }) {
  return (
    <div className="min-w-0">
      <div className="font-medium text-gray-900">
        {person.name || <span className="text-gray-400 font-normal">No name yet</span>}
        {self && <span className="text-gray-400 font-normal"> (you)</span>}
      </div>
      <div className="text-gray-600 break-words">{person.email}</div>
      {person.department && <div className="text-xs text-gray-500">{person.department}</div>}
    </div>
  );
}

function StatusBadge({ person }: { person: PersonSummary }) {
  const s = STATUS[person.status];
  return (
    <span className="shrink-0">
      <span
        className={`inline-block px-2 py-0.5 rounded-full border text-xs font-medium whitespace-nowrap ${s.className}`}
        title={s.help}
      >
        {s.label}
      </span>
      <span className="sr-only">: {s.help}</span>
      {person.status !== "active" && (
        <span className={`block text-xs mt-1 ${person.codeExpiresAt ? "text-gray-500" : "text-red-700"}`}>
          {person.codeExpiresAt
            ? `Code expires ${new Date(person.codeExpiresAt).toLocaleDateString()}`
            : "No valid code: create a new one"}
        </span>
      )}
    </span>
  );
}

function PersonActions({
  view,
  person,
  busy,
  onReset,
  onRemove,
}: {
  view: PersonView;
  person: PersonSummary;
  busy: string | null;
  onReset: (p: PersonSummary) => void;
  onRemove: (p: PersonSummary) => void;
}) {
  return (
    <>
      {!view.self && (
        <button
          onClick={() => onReset(person)}
          disabled={busy === person.id}
          className="text-blue-600 hover:text-blue-800 disabled:opacity-50"
          aria-label={
            person.status === "active" ? `Reset password for ${view.label}` : `Create a new code for ${view.label}`
          }
        >
          {person.status === "active" ? "Reset password" : "New code"}
        </button>
      )}
      {view.lastActiveAdmin ? (
        <span className="text-xs text-gray-400">Only admin</span>
      ) : (
        <button
          onClick={() => onRemove(person)}
          disabled={busy === person.id}
          className="text-red-600 hover:text-red-800 disabled:opacity-50"
          aria-label={view.self ? "Remove yourself" : `Remove ${view.label}`}
        >
          {view.self ? "Remove me" : "Remove"}
        </button>
      )}
    </>
  );
}
