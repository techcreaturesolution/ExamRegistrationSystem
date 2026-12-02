import { useEffect, useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Alert, Badge, Field, Row, Spinner } from "../components/ui";
import { api, errorMessage } from "../lib/api";
import { CATEGORY_LABELS, fmtDate, inr } from "../lib/format";
import type { VerifiedDocument } from "../lib/types";

/** Target of the QR code printed on every PDF. */
export default function Verify() {
  const { code } = useParams();
  const nav = useNavigate();
  const [input, setInput] = useState(code || "");
  const [result, setResult] = useState<{
    code: string | null;
    res: VerifiedDocument | null;
    error: string;
  }>({ code: null, res: null, error: "" });
  useEffect(() => {
    if (!code) return;
    api
      .get(`/public/verify/${encodeURIComponent(code)}`)
      .then((r) => setResult({ code, res: r.data.document, error: "" }))
      .catch((e) => setResult({ code, res: null, error: errorMessage(e) }));
  }, [code]);
  const current = result.code === code;
  const loading = Boolean(code) && !current;
  const res = current ? result.res : null;
  const error = current ? result.error : "";
  return (
    <div className="mx-auto max-w-xl space-y-4">
      <form
        className="card space-y-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (input.trim()) nav(`/verify/${input.trim()}`);
        }}
      >
        <h1 className="h1">Verify a printed document</h1>
        <p className="text-sm text-slate-600">
          Scan the QR code on an application form, challan, receipt or call
          letter, or type the code printed next to it.
        </p>
        <Field label="Verification code">
          <div className="flex gap-2">
            <input
              className="input font-mono"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder="e.g. GSSSB20262710100001-9d258cc824"
            />
            <button className="btn-primary">Verify</button>
          </div>
        </Field>
      </form>
      {loading && <Spinner />}
      <Alert>{error}</Alert>
      {res && (
        <div className="card space-y-2">
          <Alert kind="success">
            Genuine document. Compare these details with the print; they are the
            board's current records.
          </Alert>
          <Row label="Advertisement">
            {res.exam.advtNo} – {res.exam.title}
          </Row>
          <Row label="Post">{res.exam.postName}</Row>
          <Row label="Candidate">{res.candidateName}</Row>
          <Row label="Date of birth">{fmtDate(res.dob)}</Row>
          <Row label="Category">
            {CATEGORY_LABELS[res.category ?? ""] || res.category}
          </Row>
          <Row label="Application No.">{res.applicationNo}</Row>
          <Row label="Confirmation No.">{res.confirmationNo}</Row>
          <Row label="Application status">
            <Badge status={res.status} />
          </Row>
          <Row label="Fee">
            {inr(res.feeAmount)} <Badge status={res.feeStatus} />{" "}
            {res.paymentRef && (
              <span className="font-mono text-xs">{res.paymentRef}</span>
            )}
          </Row>
          {res.rollNo && <Row label="Roll No.">{res.rollNo}</Row>}
          {res.examCenter && <Row label="Exam centre">{res.examCenter}</Row>}
          {res.exam.examDate && (
            <Row label="Exam date">{fmtDate(res.exam.examDate)}</Row>
          )}
          {res.result && (
            <>
              <Row label="Result">
                {res.result.absent
                  ? "Absent"
                  : res.result.qualified
                    ? "Qualified"
                    : "Not qualified"}
              </Row>
              {!res.result.absent && (
                <>
                  <Row label="Score">{res.result.score}</Row>
                  <Row label="Rank (overall / category)">
                    {res.result.rank} / {res.result.categoryRank}
                  </Row>
                  <Row label="Cut-off">{res.result.cutoff}</Row>
                </>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
