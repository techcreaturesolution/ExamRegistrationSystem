import { useCallback, useEffect, useState } from "react";
import { Alert, Badge, Field, Row } from "./ui";
import { api, downloadFile, errorMessage } from "../lib/api";
import { runCheckout, type CheckoutOrder } from "../lib/checkout";
import { CATEGORY_LABELS, fmtDate, fmtDateTime, inr } from "../lib/format";
import type { Exam, ResultCard, ResultsInfo } from "../lib/types";

const blankItem = { questionNo: "", claimed: "", reason: "" };

export function ResultSummary({ r }: { r: ResultCard }) {
  if (r.absent)
    return <Alert kind="warn">Marked absent in the examination.</Alert>;
  return (
    <div>
      <Row label="Roll No.">{r.rollNo}</Row>
      <Row label="Category">{CATEGORY_LABELS[r.category || "GEN"]}</Row>
      {r.correct != null && (
        <Row label="Correct / wrong / blank">
          {r.correct} / {r.wrong} / {r.blank}
        </Row>
      )}
      <Row label="Raw score">{r.raw}</Row>
      {r.normalised != null && r.normalised !== r.raw && (
        <Row label="Normalised score">{r.normalised}</Row>
      )}
      <Row label="Final score">
        <b>{r.score}</b>
      </Row>
      <Row label="Overall rank / category rank">
        {r.rank ?? "—"} / {r.categoryRank ?? "—"}
      </Row>
      <Row label="Cut-off for category">{r.cutoff}</Row>
      <Row label="Result">
        <Badge
          status={r.qualified ? "verified" : "rejected"}
          label={r.qualified ? "Qualified" : "Not qualified"}
        />
      </Row>
    </div>
  );
}

/** Candidate-facing answer keys, objection window and result for one application. */
export default function ResultsPanel({
  appId,
  exam,
  gateway,
}: {
  appId: string;
  exam: Exam;
  gateway?: string;
}) {
  const [info, setInfo] = useState<ResultsInfo | null>(null);
  const [items, setItems] = useState([{ ...blankItem }]);
  const [error, setError] = useState("");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(
    () =>
      api
        .get<ResultsInfo>(`/applications/${appId}/results-info`)
        .then((r) => setInfo(r.data))
        .catch((e) => setError(errorMessage(e))),
    [appId],
  );
  useEffect(() => {
    load();
  }, [load]);
  if (!info) return error ? <Alert>{error}</Alert> : null;
  const { keys, objection, objections, result } = info;
  if (!keys.provisional && !keys.final && !result) return null;
  const slug = exam.advtNo.replace(/[^A-Za-z0-9]/g, "");
  const due = objections
    .filter((o) => o.feeStatus === "pending")
    .reduce((s, o) => s + o.fee, 0);

  async function act(fn: () => Promise<unknown>) {
    setBusy(true);
    setError("");
    setMsg("");
    try {
      await fn();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }
  const dl = (path: string, name: string) =>
    act(() => downloadFile(path, name));
  const submit = () =>
    act(async () => {
      const r = await api.post(`/applications/${appId}/objections`, {
        items: items.map((i) => ({ ...i, questionNo: Number(i.questionNo) })),
      });
      setItems([{ ...blankItem }]);
      setMsg(
        r.data.due
          ? `Objection saved. Pay ${inr(r.data.due)} to submit it.`
          : "Objection submitted.",
      );
      await load();
    });
  const pay = () =>
    act(async () => {
      const { data: o } = await api.post<CheckoutOrder>(
        `/applications/${appId}/objections/pay`,
        { provider: gateway },
      );
      await runCheckout(o, async (body) => {
        await api.post(`/applications/${appId}/payment/verify`, {
          orderId: o.orderId,
          ...body,
        });
        setMsg("Objection fee paid. Your objections are submitted.");
        await load();
      });
    });

  return (
    <div className="card space-y-3">
      <div className="h2">Answer key and result</div>
      <Alert>{error}</Alert>
      <Alert kind="success">{msg}</Alert>
      <div className="flex flex-wrap gap-2">
        {(["provisional", "final"] as const).map(
          (s) =>
            keys[s] && (
              <button
                key={s}
                className="btn-secondary btn-sm"
                disabled={busy}
                onClick={() =>
                  dl(
                    `/public/exams/${exam._id}/answer-key/${s}.pdf`,
                    `${s}-answer-key-${slug}.pdf`,
                  )
                }
              >
                ⬇ {s === "final" ? "Final" : "Provisional"} answer key (
                {fmtDate(keys[s]!.publishedAt)})
              </button>
            ),
        )}
        {result && (
          <>
            <button
              className="btn-primary btn-sm"
              disabled={busy}
              onClick={() =>
                dl(
                  `/applications/${appId}/pdf/result`,
                  `result-${result.rollNo}.pdf`,
                )
              }
            >
              ⬇ Result / score card PDF
            </button>
            <button
              className="btn-secondary btn-sm"
              disabled={busy}
              onClick={() =>
                dl(
                  `/public/exams/${exam._id}/merit-list.pdf`,
                  `merit-list-${slug}.pdf`,
                )
              }
            >
              ⬇ Merit list
            </button>
          </>
        )}
      </div>
      {result && <ResultSummary r={result} />}

      {(objection.open || objections.length > 0) && (
        <div className="space-y-2 border-t border-slate-100 pt-3">
          <div className="font-semibold">Objections to the provisional key</div>
          <p className="text-sm text-slate-600">
            Window: {fmtDateTime(objection.start)} to{" "}
            {fmtDateTime(objection.end)}
            {objection.fee
              ? ` · Fee ${inr(objection.fee)} per question (refund rules as per the advertisement)`
              : " · No fee"}
          </p>
          {objections.length > 0 && (
            <table className="table">
              <thead>
                <tr>
                  <th>Q.</th>
                  <th>Key / your answer</th>
                  <th>Reason</th>
                  <th>Fee</th>
                  <th>Decision</th>
                  <th />
                </tr>
              </thead>
              <tbody>
                {objections.map((o) => (
                  <tr key={o._id}>
                    <td>{o.questionNo}</td>
                    <td>
                      {o.keyAnswer} → <b>{o.claimed}</b>
                    </td>
                    <td className="max-w-xs text-xs">{o.reason}</td>
                    <td>
                      {o.feeStatus === "not_required" ? (
                        "—"
                      ) : (
                        <Badge status={o.feeStatus} />
                      )}
                    </td>
                    <td>
                      <Badge
                        status={
                          o.status === "accepted"
                            ? "verified"
                            : o.status === "rejected"
                              ? "rejected"
                              : "pending"
                        }
                        label={o.status}
                      />
                      {o.response && (
                        <div className="text-xs text-slate-600">
                          {o.response}
                        </div>
                      )}
                    </td>
                    <td>
                      {o.feeStatus === "pending" && objection.open && (
                        <button
                          className="btn-secondary btn-sm"
                          disabled={busy}
                          onClick={() =>
                            act(() =>
                              api
                                .delete(
                                  `/applications/${appId}/objections/${o._id}`,
                                )
                                .then(load),
                            )
                          }
                        >
                          Remove
                        </button>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {due > 0 && objection.open && (
            <div className="flex items-center gap-3">
              <span className="text-sm">
                Objection fee due: <b>{inr(due)}</b>. Unpaid objections are not
                considered.
              </span>
              <button
                className="btn-success btn-sm"
                disabled={busy}
                onClick={pay}
              >
                Pay {inr(due)} online
              </button>
            </div>
          )}
          {objection.open && (
            <div className="space-y-2 rounded-lg bg-slate-50 p-3">
              {items.map((it, i) => (
                <div
                  key={i}
                  className="grid gap-2 md:grid-cols-[6rem_8rem_1fr_auto]"
                >
                  <Field label="Question no.">
                    <input
                      className="input"
                      type="number"
                      min={1}
                      max={keys.provisional?.questions}
                      value={it.questionNo}
                      onChange={(e) =>
                        setItems(
                          items.map((x, j) =>
                            j === i ? { ...x, questionNo: e.target.value } : x,
                          ),
                        )
                      }
                    />
                  </Field>
                  <Field label="Correct answer" hint="e.g. B, or A/C">
                    <input
                      className="input uppercase"
                      value={it.claimed}
                      onChange={(e) =>
                        setItems(
                          items.map((x, j) =>
                            j === i ? { ...x, claimed: e.target.value } : x,
                          ),
                        )
                      }
                    />
                  </Field>
                  <Field label="Reason and reference">
                    <input
                      className="input"
                      value={it.reason}
                      onChange={(e) =>
                        setItems(
                          items.map((x, j) =>
                            j === i ? { ...x, reason: e.target.value } : x,
                          ),
                        )
                      }
                    />
                  </Field>
                  {items.length > 1 && (
                    <button
                      className="btn-secondary btn-sm self-end"
                      onClick={() => setItems(items.filter((_, j) => j !== i))}
                    >
                      ✕
                    </button>
                  )}
                </div>
              ))}
              <div className="flex gap-2">
                <button
                  className="btn-secondary btn-sm"
                  disabled={items.length >= 25}
                  onClick={() => setItems([...items, { ...blankItem }])}
                >
                  + Another question
                </button>
                <button
                  className="btn-primary btn-sm"
                  disabled={
                    busy ||
                    items.some(
                      (i) =>
                        !i.questionNo ||
                        !i.claimed ||
                        i.reason.trim().length < 10,
                    )
                  }
                  onClick={submit}
                >
                  Save objection{items.length > 1 ? "s" : ""}
                </button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
