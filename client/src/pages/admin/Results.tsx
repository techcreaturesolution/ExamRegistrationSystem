import { useCallback, useEffect, useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Alert, Badge, Field, Spinner, Stat } from "../../components/ui";
import { api, downloadFile, errorMessage } from "../../lib/api";
import { CATEGORY_LABELS, fmtDateTime } from "../../lib/format";
import type { Category, Exam, Objection, ResultCard } from "../../lib/types";

const CATS = Object.keys(CATEGORY_LABELS) as Category[];
type Stage = "provisional" | "final";
interface Key {
  answers: string[];
  publishedAt?: string;
  notes?: string;
}
interface Setup {
  exam: Exam;
  keys: Partial<Record<Stage, Key>>;
  objections: {
    questionNo: number;
    pending: number;
    accepted: number;
    rejected: number;
  }[];
  results: {
    uploaded: number;
    absent: number;
    ranked: number;
    qualified: number;
  };
  objectionWindowOpen: boolean;
}
type Row = ResultCard & { female?: boolean; pwd?: boolean };

const local = (d?: string) =>
  d
    ? new Date(new Date(d).getTime() - new Date().getTimezoneOffset() * 60000)
        .toISOString()
        .slice(0, 16)
    : "";

/** Answer keys, objections, score upload, normalisation, cut-offs, merit list and result publication for one advertisement. */
export default function Results() {
  const { id } = useParams();
  const [d, setD] = useState<Setup | null>(null);
  const [s, setS] = useState<Record<string, unknown>>({});
  const [keyText, setKeyText] = useState<Record<Stage, string>>({
    provisional: "",
    final: "",
  });
  const [csv, setCsv] = useState("");
  const [upload, setUpload] = useState<{
    saved: number;
    valid: number;
    errors: string[];
    errorCount: number;
  } | null>(null);
  const [decide, setDecide] = useState({
    questionNo: 0,
    status: "accepted",
    response: "",
    revisedAnswer: "",
  });
  const [list, setList] = useState<Objection[] | null>(null);
  const [rows, setRows] = useState<{
    results: Row[];
    page: number;
    pages: number;
    total: number;
  } | null>(null);
  const [filter, setFilter] = useState({
    category: "",
    qualified: "",
    page: 1,
  });
  const [ratio, setRatio] = useState(3);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    const r = await api.get<Setup>(`/admin/exams/${id}/results-setup`);
    const e = r.data.exam;
    setD(r.data);
    setS({
      questionCount: e.questionCount || 0,
      marksPerQuestion: e.marksPerQuestion ?? 1,
      negativeMarks: e.negativeMarks || 0,
      objectionStart: local(e.objectionStart),
      objectionEnd: local(e.objectionEnd),
      objectionFee: e.objectionFee || 0,
      normalisation: e.normalisation || "none",
      cutoffs: { ...e.cutoffs },
      vacancies: { ...e.vacancies },
    });
    setKeyText({
      provisional: r.data.keys.provisional?.answers.join(",") || "",
      final: r.data.keys.final?.answers.join(",") || "",
    });
  }, [id]);
  const loadRows = useCallback(() => {
    const q = new URLSearchParams({
      page: String(filter.page),
      ...(filter.category && { category: filter.category }),
      ...(filter.qualified && { qualified: filter.qualified }),
    });
    return api
      .get(`/admin/exams/${id}/results?${q}`)
      .then((r) => setRows(r.data));
  }, [id, filter]);
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    load().catch((e) => setError(errorMessage(e)));
  }, [load]);
  useEffect(() => {
    loadRows().catch((e) => setError(errorMessage(e)));
  }, [loadRows]);

  async function act(fn: () => Promise<unknown>, done?: string) {
    setBusy(true);
    setError("");
    setMsg("");
    try {
      await fn();
      if (done) setMsg(done);
      await load();
      await loadRows();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  if (!d) return error ? <Alert>{error}</Alert> : <Spinner />;
  const { exam, keys } = d;
  const slug = exam.advtNo.replace(/[^A-Za-z0-9]/g, "");
  const locked = Boolean(exam.resultPublished);
  const dl = (path: string, name: string) =>
    downloadFile(path, name).catch((e) => setError(errorMessage(e)));
  const num = (k: string) => (e: React.ChangeEvent<HTMLInputElement>) =>
    setS({ ...s, [k]: e.target.value });
  const perCat =
    (k: "cutoffs" | "vacancies", c: Category) =>
    (e: React.ChangeEvent<HTMLInputElement>) =>
      setS({ ...s, [k]: { ...(s[k] as object), [c]: e.target.value } });
  const pendingQs = d.objections.filter((o) => o.pending > 0).length;

  return (
    <div className="space-y-4">
      <div className="card space-y-3">
        <div className="flex items-center justify-between">
          <h1 className="h1">
            Answer key and results · {exam.advtNo} {exam.title}
          </h1>
          <Link className="btn-secondary btn-sm" to="/admin/exams">
            ← Advertisements
          </Link>
        </div>
        <Alert>{error}</Alert>
        <Alert kind="success">{msg}</Alert>
        <div className="grid gap-3 md:grid-cols-5">
          <Stat
            label="Provisional key"
            value={
              keys.provisional?.publishedAt
                ? "Published"
                : keys.provisional
                  ? "Draft"
                  : "—"
            }
          />
          <Stat
            label="Objections pending"
            value={d.objections.reduce((n, o) => n + o.pending, 0)}
            tone={pendingQs ? "text-amber-700" : "text-slate-900"}
            hint={d.objectionWindowOpen ? "Window open" : "Window closed"}
          />
          <Stat
            label="Final key"
            value={
              keys.final?.publishedAt ? "Published" : keys.final ? "Draft" : "—"
            }
          />
          <Stat
            label="Scores uploaded"
            value={d.results.uploaded}
            hint={`${d.results.absent} absent`}
          />
          <Stat
            label="Qualified"
            value={d.results.qualified}
            hint={
              locked
                ? `Published ${fmtDateTime(exam.resultPublishedAt)}`
                : "Not published"
            }
            tone={locked ? "text-emerald-700" : "text-slate-900"}
          />
        </div>
      </div>

      <div className="card space-y-3">
        <div className="h2">1. Marking scheme, objection window, cut-offs</div>
        {locked && (
          <Alert kind="warn">
            The result is published. Withdraw it to change the marking scheme or
            cut-offs.
          </Alert>
        )}
        <div className="grid gap-3 md:grid-cols-4">
          <Field label="Questions">
            <input
              className="input"
              type="number"
              min={0}
              value={String(s.questionCount)}
              onChange={num("questionCount")}
              disabled={locked}
            />
          </Field>
          <Field label="Marks per correct answer">
            <input
              className="input"
              type="number"
              step="0.01"
              min={0}
              value={String(s.marksPerQuestion)}
              onChange={num("marksPerQuestion")}
              disabled={locked}
            />
          </Field>
          <Field label="Negative marks per wrong answer">
            <input
              className="input"
              type="number"
              step="0.01"
              min={0}
              value={String(s.negativeMarks)}
              onChange={num("negativeMarks")}
              disabled={locked}
            />
          </Field>
          <Field label="Normalisation" hint="Z-score equalises shifts">
            <select
              className="input"
              value={String(s.normalisation)}
              onChange={(e) => setS({ ...s, normalisation: e.target.value })}
              disabled={locked}
            >
              <option value="none">None (single shift)</option>
              <option value="zscore">Z-score across shifts</option>
            </select>
          </Field>
          <Field label="Objections open">
            <input
              className="input"
              type="datetime-local"
              value={String(s.objectionStart)}
              onChange={num("objectionStart")}
            />
          </Field>
          <Field label="Objections close">
            <input
              className="input"
              type="datetime-local"
              value={String(s.objectionEnd)}
              onChange={num("objectionEnd")}
            />
          </Field>
          <Field label="Fee per objection (₹)">
            <input
              className="input"
              type="number"
              min={0}
              value={String(s.objectionFee)}
              onChange={num("objectionFee")}
            />
          </Field>
        </div>
        <table className="table">
          <thead>
            <tr>
              <th />
              {CATS.map((c) => (
                <th key={c}>{CATEGORY_LABELS[c]}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {(["cutoffs", "vacancies"] as const).map((k) => (
              <tr key={k}>
                <td className="font-medium">
                  {k === "cutoffs" ? "Cut-off score" : "Vacancies"}
                </td>
                {CATS.map((c) => (
                  <td key={c}>
                    <input
                      className="input w-24"
                      type="number"
                      step="0.01"
                      min={0}
                      value={String(
                        (s[k] as Record<string, unknown>)?.[c] ?? "",
                      )}
                      onChange={perCat(k, c)}
                      disabled={locked && k === "cutoffs"}
                    />
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
        <div className="text-xs text-slate-500">
          Categories without their own cut-off use the General cut-off.
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            className="btn-primary btn-sm"
            disabled={busy}
            onClick={() =>
              act(
                () =>
                  api.patch(`/admin/exams/${id}/result-settings`, {
                    ...(locked
                      ? {
                          objectionStart: s.objectionStart,
                          objectionEnd: s.objectionEnd,
                          objectionFee: s.objectionFee,
                          vacancies: s.vacancies,
                        }
                      : s),
                    objectionStart: s.objectionStart
                      ? new Date(String(s.objectionStart))
                      : "",
                    objectionEnd: s.objectionEnd
                      ? new Date(String(s.objectionEnd))
                      : "",
                  }),
                locked
                  ? "Objection and vacancy settings saved"
                  : "Settings saved",
              )
            }
          >
            Save settings
          </button>
          <span className="ml-4 text-sm">Suggest cut-offs at</span>
          <input
            className="input w-20"
            type="number"
            min={1}
            step="0.5"
            value={ratio}
            onChange={(e) => setRatio(Number(e.target.value))}
          />
          <span className="text-sm">× vacancies</span>
          <button
            className="btn-secondary btn-sm"
            disabled={busy || locked || !d.results.ranked}
            onClick={async () => {
              // Not act(): its reload would overwrite the suggested values before they are saved.
              setError("");
              setMsg("");
              try {
                const r = await api.get(
                  `/admin/exams/${id}/cutoff-suggestion?ratio=${ratio}`,
                );
                setS((cur) => ({
                  ...cur,
                  cutoffs: Object.fromEntries(
                    Object.entries(
                      r.data.suggestion as Record<string, number | null>,
                    ).map(([c, v]) => [
                      c,
                      v ?? (cur.cutoffs as Record<string, unknown>)?.[c] ?? "",
                    ]),
                  ),
                }));
                setMsg(
                  "Suggested cut-offs filled in. Review and save, then compute again.",
                );
              } catch (e) {
                setError(errorMessage(e));
              }
            }}
          >
            Suggest
          </button>
        </div>
      </div>

      <div className="card space-y-3">
        <div className="h2">2. Answer keys</div>
        <p className="text-sm text-slate-600">
          One answer per question in order, e.g. <code>ABCDA</code> or{" "}
          <code>A,B,C/D,X</code>. Use A/C when both are right and X to drop a
          question (everyone gets the marks).
        </p>
        {(["provisional", "final"] as const).map((st) => (
          <div key={st} className="space-y-2">
            <div className="flex items-center gap-2 font-medium">
              {st === "final" ? "Final key" : "Provisional key"}
              {keys[st]?.publishedAt ? (
                <Badge
                  status="verified"
                  label={`Published ${fmtDateTime(keys[st]!.publishedAt)}`}
                />
              ) : keys[st] ? (
                <Badge status="pending" label="Draft" />
              ) : null}
            </div>
            <textarea
              className="input font-mono"
              rows={2}
              value={keyText[st]}
              disabled={
                Boolean(keys[st]?.publishedAt) ||
                (st === "final" && !keys.provisional?.publishedAt)
              }
              onChange={(e) => setKeyText({ ...keyText, [st]: e.target.value })}
            />
            <div className="flex flex-wrap gap-2">
              {!keys[st]?.publishedAt && (
                <>
                  <button
                    className="btn-secondary btn-sm"
                    disabled={busy || !keyText[st].trim()}
                    onClick={() =>
                      act(
                        () =>
                          api.put(`/admin/exams/${id}/answer-key/${st}`, {
                            answers: keyText[st],
                          }),
                        "Key saved",
                      )
                    }
                  >
                    Save draft
                  </button>
                  <button
                    className="btn-primary btn-sm"
                    disabled={busy || !keys[st]}
                    onClick={() =>
                      window.confirm(
                        `Publish the ${st} key? Candidates will see it.`,
                      ) &&
                      act(
                        () =>
                          api.post(
                            `/admin/exams/${id}/answer-key/${st}/publish`,
                          ),
                        "Key published",
                      )
                    }
                  >
                    Publish
                  </button>
                </>
              )}
              {keys[st] && (
                <button
                  className="btn-secondary btn-sm"
                  onClick={() =>
                    dl(
                      `/admin/exams/${id}/answer-key/${st}.pdf`,
                      `${st}-answer-key-${slug}.pdf`,
                    )
                  }
                >
                  ⬇ PDF
                </button>
              )}
            </div>
          </div>
        ))}
      </div>

      <div className="card space-y-3">
        <div className="h2">3. Objections</div>
        {d.objections.length === 0 ? (
          <p className="text-sm text-slate-500">No paid objections received.</p>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>Q.</th>
                <th>Key</th>
                <th>Pending</th>
                <th>Accepted</th>
                <th>Rejected</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {d.objections.map((o) => (
                <tr
                  key={o.questionNo}
                  className={o.pending ? "bg-amber-50" : ""}
                >
                  <td>{o.questionNo}</td>
                  <td className="font-mono">
                    {keys.provisional?.answers[o.questionNo - 1]}
                  </td>
                  <td>{o.pending}</td>
                  <td>{o.accepted}</td>
                  <td>{o.rejected}</td>
                  <td className="flex gap-1">
                    <button
                      className="btn-secondary btn-sm"
                      onClick={() =>
                        api
                          .get(
                            `/admin/exams/${id}/objections?questionNo=${o.questionNo}`,
                          )
                          .then(
                            (r) => setList(r.data.objections),
                            (e) => setError(errorMessage(e)),
                          )
                      }
                    >
                      View
                    </button>
                    {!keys.final?.publishedAt && (
                      <button
                        className="btn-secondary btn-sm"
                        onClick={() =>
                          setDecide({
                            questionNo: o.questionNo,
                            status: "accepted",
                            response: "",
                            revisedAnswer: "",
                          })
                        }
                      >
                        Decide
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
        {list && (
          <div className="max-h-64 overflow-auto rounded border border-slate-200">
            <table className="table">
              <tbody>
                {list.map((o) => (
                  <tr key={o._id}>
                    <td>Q{o.questionNo}</td>
                    <td>{o.application?.rollNo}</td>
                    <td>
                      {o.keyAnswer} → <b>{o.claimed}</b>
                    </td>
                    <td className="text-xs">{o.reason}</td>
                    <td>{o.status}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {decide.questionNo > 0 && (
          <div className="grid gap-2 rounded-lg bg-slate-50 p-3 md:grid-cols-4">
            <Field label={`Question ${decide.questionNo}`}>
              <select
                className="input"
                value={decide.status}
                onChange={(e) =>
                  setDecide({ ...decide, status: e.target.value })
                }
              >
                <option value="accepted">Accept</option>
                <option value="rejected">Reject</option>
              </select>
            </Field>
            {decide.status === "accepted" && (
              <Field
                label="Revised answer"
                hint="Blank keeps the key; X drops the question"
              >
                <input
                  className="input uppercase"
                  value={decide.revisedAnswer}
                  onChange={(e) =>
                    setDecide({ ...decide, revisedAnswer: e.target.value })
                  }
                />
              </Field>
            )}
            <Field label="Response to candidates" className="md:col-span-2">
              <input
                className="input"
                value={decide.response}
                onChange={(e) =>
                  setDecide({ ...decide, response: e.target.value })
                }
              />
            </Field>
            <div className="flex gap-2 md:col-span-4">
              <button
                className="btn-primary btn-sm"
                disabled={busy || decide.response.trim().length < 3}
                onClick={() =>
                  act(
                    () =>
                      api
                        .post(`/admin/exams/${id}/objections/decide`, {
                          ...decide,
                          revisedAnswer: decide.revisedAnswer || undefined,
                        })
                        .then(() => setDecide({ ...decide, questionNo: 0 })),
                    "Decision saved; the final key draft is updated",
                  )
                }
              >
                Save decision
              </button>
              <button
                className="btn-secondary btn-sm"
                onClick={() => setDecide({ ...decide, questionNo: 0 })}
              >
                Cancel
              </button>
            </div>
          </div>
        )}
      </div>

      <div className="card space-y-3">
        <div className="h2">4. Upload scores</div>
        <p className="text-sm text-slate-600">
          CSV with a header row: <code>rollNo</code> and either{" "}
          <code>responses</code> (OMR answers, scored against the final key) or{" "}
          <code>score</code>; optional <code>shift</code> and{" "}
          <code>absent</code> (Y/N). Re-uploading a roll number replaces its
          row.
        </p>
        <input
          type="file"
          accept=".csv,text/csv"
          disabled={locked}
          onChange={(e) => {
            const file = e.target.files?.[0];
            if (file) file.text().then(setCsv);
          }}
        />
        <textarea
          className="input font-mono text-xs"
          rows={4}
          value={csv}
          disabled={locked}
          placeholder={
            "rollNo,shift,responses,absent\n260001,1,ABCDA-BC,\n260002,2,,Y"
          }
          onChange={(e) => setCsv(e.target.value)}
        />
        <div className="flex gap-2">
          <button
            className="btn-secondary btn-sm"
            disabled={busy || !csv.trim() || locked}
            onClick={() =>
              act(async () =>
                setUpload(
                  (
                    await api.post(`/admin/exams/${id}/scores`, {
                      csv,
                      dryRun: true,
                    })
                  ).data,
                ),
              )
            }
          >
            Check file
          </button>
          <button
            className="btn-primary btn-sm"
            disabled={busy || !csv.trim() || locked}
            onClick={() =>
              act(
                async () =>
                  setUpload(
                    (await api.post(`/admin/exams/${id}/scores`, { csv })).data,
                  ),
                "Scores uploaded. Compute the result next.",
              )
            }
          >
            Upload
          </button>
        </div>
        {upload && (
          <Alert kind={upload.errorCount ? "warn" : "info"}>
            {upload.valid} valid row(s)
            {upload.saved
              ? `, ${upload.saved} saved`
              : " (not saved yet)"}; {upload.errorCount} error(s).
            {upload.errors.length > 0 && (
              <ul className="mt-1 list-disc pl-5 text-xs">
                {upload.errors.slice(0, 20).map((x) => (
                  <li key={x}>{x}</li>
                ))}
              </ul>
            )}
          </Alert>
        )}
      </div>

      <div className="card space-y-3">
        <div className="h2">5. Compute and publish</div>
        <div className="flex flex-wrap gap-2">
          <button
            className="btn-primary btn-sm"
            disabled={busy || locked || !d.results.uploaded}
            onClick={() =>
              act(async () => {
                const r = (await api.post(`/admin/exams/${id}/results/compute`))
                  .data;
                setMsg(
                  `Computed ${r.present} present, ${r.absent} absent, ${r.qualified} qualified.`,
                );
              })
            }
          >
            Compute scores and ranks
          </button>
          {locked ? (
            <button
              className="btn-secondary btn-sm"
              disabled={busy}
              onClick={() =>
                window.confirm("Withdraw the published result?") &&
                act(
                  () =>
                    api.post(`/admin/exams/${id}/results/publish`, {
                      published: false,
                    }),
                  "Result withdrawn",
                )
              }
            >
              Withdraw result
            </button>
          ) : (
            <button
              className="btn-success btn-sm"
              disabled={busy || !d.results.ranked}
              onClick={() =>
                window.confirm(
                  "Publish the result? Candidates will be able to see and download it.",
                ) &&
                act(
                  () =>
                    api.post(`/admin/exams/${id}/results/publish`, {
                      published: true,
                    }),
                  "Result published",
                )
              }
            >
              Publish result
            </button>
          )}
          <button
            className="btn-secondary btn-sm"
            disabled={!d.results.ranked}
            onClick={() =>
              dl(`/admin/exams/${id}/results.csv`, `results-${slug}.csv`)
            }
          >
            ⬇ Results CSV
          </button>
          <button
            className="btn-secondary btn-sm"
            disabled={!d.results.ranked}
            onClick={() =>
              dl(`/admin/exams/${id}/merit-list.pdf`, `merit-list-${slug}.pdf`)
            }
          >
            ⬇ Merit list PDF
          </button>
        </div>
        <div className="flex flex-wrap gap-2">
          <select
            className="input w-40"
            value={filter.category}
            onChange={(e) =>
              setFilter({ ...filter, category: e.target.value, page: 1 })
            }
          >
            <option value="">All categories</option>
            {CATS.map((c) => (
              <option key={c} value={c}>
                {CATEGORY_LABELS[c]}
              </option>
            ))}
          </select>
          <select
            className="input w-40"
            value={filter.qualified}
            onChange={(e) =>
              setFilter({ ...filter, qualified: e.target.value, page: 1 })
            }
          >
            <option value="">All</option>
            <option value="true">Qualified</option>
            <option value="false">Not qualified</option>
          </select>
        </div>
        {rows && (
          <>
            <table className="table">
              <thead>
                <tr>
                  <th>Rank</th>
                  <th>Roll No.</th>
                  <th>Name</th>
                  <th>Category</th>
                  <th>Shift</th>
                  <th>Raw</th>
                  <th>Final</th>
                  <th>Cat. rank</th>
                  <th>Result</th>
                </tr>
              </thead>
              <tbody>
                {rows.results.map((x) => (
                  <tr key={x.rollNo}>
                    <td>{x.rank ?? "—"}</td>
                    <td className="font-mono">{x.rollNo}</td>
                    <td>{x.name}</td>
                    <td>{x.category}</td>
                    <td>{x.shift}</td>
                    <td>{x.absent ? "Absent" : x.raw}</td>
                    <td>{x.score ?? "—"}</td>
                    <td>{x.categoryRank ?? "—"}</td>
                    <td>
                      {x.absent ? (
                        "—"
                      ) : (
                        <Badge
                          status={x.qualified ? "verified" : "rejected"}
                          label={x.qualified ? "Qualified" : "Not qualified"}
                        />
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
            <div className="flex items-center gap-2 text-sm">
              {rows.total} row(s) · page {rows.page} of {rows.pages || 1}
              <button
                className="btn-secondary btn-sm"
                disabled={filter.page <= 1}
                onClick={() => setFilter({ ...filter, page: filter.page - 1 })}
              >
                ‹
              </button>
              <button
                className="btn-secondary btn-sm"
                disabled={filter.page >= rows.pages}
                onClick={() => setFilter({ ...filter, page: filter.page + 1 })}
              >
                ›
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
