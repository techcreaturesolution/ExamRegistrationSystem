import { useEffect, useState, type FormEvent } from "react";
import { Captcha, emptyCaptcha } from "../components/Captcha";
import { ResultSummary } from "../components/ResultsPanel";
import { Alert, Empty, Field } from "../components/ui";
import { api, downloadFile, errorMessage } from "../lib/api";
import { fmtDate } from "../lib/format";
import { useT } from "../lib/i18n";
import type { Exam, ResultCard } from "../lib/types";

type PublicExam = Pick<
  Exam,
  | "_id"
  | "advtNo"
  | "title"
  | "postName"
  | "examDate"
  | "resultPublished"
  | "resultPublishedAt"
> & { keys: Partial<Record<"provisional" | "final", string>> };

/** Public answer keys, merit lists and result lookup by roll number + date of birth. */
export default function Results() {
  const t = useT();
  const [exams, setExams] = useState<PublicExam[] | null>(null);
  const [f, setF] = useState({ examId: "", rollNo: "", dob: "" });
  const [cap, setCap] = useState(emptyCaptcha);
  const [capKey, setCapKey] = useState(0);
  const [res, setRes] = useState<{
    result: ResultCard;
    exam: { advtNo: string; title: string };
    pdf: string;
  } | null>(null);
  const [error, setError] = useState("");
  useEffect(() => {
    api
      .get<{ exams: PublicExam[] }>("/public/results")
      .then((r) => setExams(r.data.exams))
      .catch((e) => setError(errorMessage(e)));
  }, []);
  const slug = (s: string) => s.replace(/[^A-Za-z0-9]/g, "");
  const dl = (path: string, name: string) =>
    downloadFile(path, name).catch((e) => setError(errorMessage(e)));
  async function lookup(e: FormEvent) {
    e.preventDefault();
    setError("");
    setRes(null);
    try {
      setRes((await api.post("/public/result", { ...f, ...cap })).data);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setCapKey((k) => k + 1);
    }
  }
  const published = (exams || []).filter((x) => x.resultPublished);
  return (
    <div className="space-y-4">
      <div className="card space-y-3">
        <h1 className="h1">{t("Answer keys and results")}</h1>
        <Alert>{error && t(error)}</Alert>
        {!exams ? null : exams.length === 0 ? (
          <Empty>{t("No answer key or result has been published yet.")}</Empty>
        ) : (
          <table className="table">
            <thead>
              <tr>
                <th>{t("Advertisement")}</th>
                <th>{t("Exam date")}</th>
                <th>{t("Downloads")}</th>
              </tr>
            </thead>
            <tbody>
              {exams.map((x) => (
                <tr key={x._id}>
                  <td>
                    <b>{x.advtNo}</b> {x.title}
                  </td>
                  <td>{fmtDate(x.examDate)}</td>
                  <td className="flex flex-wrap gap-1">
                    {(["provisional", "final"] as const).map(
                      (s) =>
                        x.keys[s] && (
                          <button
                            key={s}
                            className="btn-secondary btn-sm"
                            onClick={() =>
                              dl(
                                `/public/exams/${x._id}/answer-key/${s}.pdf`,
                                `${s}-answer-key-${slug(x.advtNo)}.pdf`,
                              )
                            }
                          >
                            ⬇{" "}
                            {t(s === "final" ? "Final key" : "Provisional key")}
                          </button>
                        ),
                    )}
                    {x.resultPublished && (
                      <button
                        className="btn-secondary btn-sm"
                        onClick={() =>
                          dl(
                            `/public/exams/${x._id}/merit-list.pdf`,
                            `merit-list-${slug(x.advtNo)}.pdf`,
                          )
                        }
                      >
                        ⬇ {t("Merit list")}
                      </button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </div>
      {published.length > 0 && (
        <form onSubmit={lookup} className="card mx-auto max-w-xl space-y-4">
          <div className="h2">{t("Check your result")}</div>
          <Field label={t("Advertisement")} required>
            <select
              className="input"
              value={f.examId}
              onChange={(e) => setF({ ...f, examId: e.target.value })}
              required
            >
              <option value="">{t("Select")}</option>
              {published.map((x) => (
                <option key={x._id} value={x._id}>
                  {x.advtNo} – {x.title}
                </option>
              ))}
            </select>
          </Field>
          <div className="grid gap-4 md:grid-cols-2">
            <Field label={t("Roll number")} required>
              <input
                className="input"
                value={f.rollNo}
                onChange={(e) => setF({ ...f, rollNo: e.target.value })}
                required
              />
            </Field>
            <Field label={t("Date of birth")} required>
              <input
                className="input"
                type="date"
                value={f.dob}
                onChange={(e) => setF({ ...f, dob: e.target.value })}
                required
              />
            </Field>
          </div>
          <Captcha value={cap} onChange={setCap} reloadKey={capKey} />
          <button className="btn-primary">{t("Check result")}</button>
        </form>
      )}
      {res && (
        <div className="card mx-auto max-w-xl space-y-2">
          <div className="flex items-center justify-between">
            <div className="h2">{res.result.name}</div>
            <button
              className="btn-primary btn-sm"
              onClick={() => dl(res.pdf, `result-${res.result.rollNo}.pdf`)}
            >
              ⬇ Score card PDF
            </button>
          </div>
          <div className="text-sm text-slate-600">
            {res.exam.advtNo} – {res.exam.title}
          </div>
          <ResultSummary r={res.result} />
        </div>
      )}
    </div>
  );
}
