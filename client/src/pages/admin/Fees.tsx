import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { Alert, Field, Spinner, Stat } from '../../components/ui';
import { api, downloadFile, errorMessage } from '../../lib/api';
import { CATEGORY_LABELS, fmtDateTime, inr } from '../../lib/format';
import type { CountAmount, Exam, FeeReport, ImportResult } from '../../lib/types';

const RESULT_LABELS: Record<string, string> = {
  paid: 'Marked paid',
  already_paid: 'Already paid',
  not_found: 'Challan not found',
  amount_mismatch: 'Amount does not match',
  not_payable: 'Not payable (draft / rejected / no fee)',
  invalid_row: 'Invalid row',
  duplicate_in_file: 'Duplicate in file',
};

function Breakdown({ title, data, labels = {} }: { title: string; data?: Record<string, CountAmount>; labels?: Record<string, string> }) {
  const rows = Object.entries(data || {});
  return (
    <div className="card">
      <div className="h2 mb-2">{title}</div>
      {rows.length ? (
        <table className="table">
          <tbody>
            {rows.map(([k, v]) => (
              <tr key={k}>
                <td>{labels[k] || k}</td>
                <td className="text-right">{v.count}</td>
                <td className="text-right">{inr(v.amount)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      ) : (
        <div className="text-sm text-slate-500">No data</div>
      )}
    </div>
  );
}

export default function Fees() {
  const [exams, setExams] = useState<Exam[]>([]);
  const [q, setQ] = useState({ exam: '', from: '', to: '' });
  const [rep, setRep] = useState<FeeReport | null>(null);
  const [error, setError] = useState('');
  const [file, setFile] = useState<File | null>(null);
  const [imp, setImp] = useState<ImportResult | null>(null);
  const [busy, setBusy] = useState(false);
  const qs = new URLSearchParams(Object.entries(q).filter(([, v]) => v)).toString();
  const load = useCallback(
    () =>
      api
        .get(`/admin/reports/fees${qs ? `?${qs}` : ''}`)
        .then((r) => setRep(r.data))
        .catch((e) => setError(errorMessage(e))),
    [qs],
  );
  useEffect(() => {
    api.get('/admin/exams').then((r) => setExams(r.data.exams));
  }, []);
  useEffect(() => {
    load();
  }, [load]);

  async function runImport(dryRun: boolean) {
    if (!file) return;
    setBusy(true);
    setError('');
    try {
      const csv = await file.text();
      setImp((await api.post<ImportResult>('/admin/fees/import', { csv, dryRun })).data);
      if (!dryRun) load();
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(false);
    }
  }

  const paid = rep?.byStatus?.paid || { count: 0, amount: 0 };
  const pending = rep?.byStatus?.pending || { count: 0, amount: 0 };
  const recon = rep?.reconciliation ?? { onlineWithoutPayment: [], unmatchedPayments: [] };
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="h1">Fees, reports and reconciliation</h1>
        <button className="btn-secondary" onClick={() => downloadFile(`/admin/reports/fees.csv${qs ? `?${qs}` : ''}`, 'fee-collection.csv').catch((e) => setError(errorMessage(e)))}>
          ⬇ Fee collection CSV
        </button>
      </div>
      <div className="card grid gap-3 md:grid-cols-4">
        <Field label="Advertisement">
          <select className="input" value={q.exam} onChange={(e) => setQ({ ...q, exam: e.target.value })}>
            <option value="">All</option>
            {exams.map((e) => (
              <option key={e._id} value={e._id}>
                {e.advtNo} – {e.title}
              </option>
            ))}
          </select>
        </Field>
        <Field label="Paid from">
          <input className="input" type="date" value={q.from} onChange={(e) => setQ({ ...q, from: e.target.value })} />
        </Field>
        <Field label="Paid to">
          <input className="input" type="date" value={q.to} onChange={(e) => setQ({ ...q, to: e.target.value })} />
        </Field>
      </div>
      <Alert>{error}</Alert>
      {!rep ? (
        <Spinner />
      ) : (
        <>
          <div className="grid gap-4 md:grid-cols-4 xl:grid-cols-5">
            <Stat label="Fees collected" value={inr(paid.amount)} hint={`${paid.count} application(s)${q.from || q.to ? ' in the selected dates' : ''}`} tone="text-emerald-700" />
            <Stat label="Fees outstanding" value={inr(pending.amount)} hint={`${pending.count} application(s), as of today`} tone="text-amber-700" />
            <Stat label="Online" value={inr(rep.byMode.online?.amount)} hint={`${rep.byMode.online?.count || 0} payment(s)`} />
            <Stat label="Challan" value={inr(rep.byMode.challan?.amount)} hint={`${rep.byMode.challan?.count || 0} payment(s)`} />
            {rep.byMode.unknown && <Stat label="Mode not recorded" value={inr(rep.byMode.unknown.amount)} hint={`${rep.byMode.unknown.count} payment(s), marked paid before modes were tracked`} />}
          </div>
          <div className="grid gap-4 lg:grid-cols-3">
            <Breakdown title="Paid by category" data={rep.byCategory} labels={CATEGORY_LABELS} />
            <div className="card">
              <div className="h2 mb-2">Gateway transactions</div>
              <table className="table">
                <tbody>
                  {rep.gateway.map((g) => (
                    <tr key={`${g.provider}-${g.status}`}>
                      <td>{g.provider}</td>
                      <td>{g.status}</td>
                      <td className="text-right">{g.count}</td>
                      <td className="text-right">{inr(g.amount)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="card">
              <div className="h2 mb-2">Daily collection</div>
              <div className="max-h-64 overflow-y-auto">
                <table className="table">
                  <tbody>
                    {rep.byDay.map((d) => (
                      <tr key={d.date}>
                        <td>{d.date}</td>
                        <td className="text-right">{d.count}</td>
                        <td className="text-right">{inr(d.amount)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          </div>
          <div className="card overflow-x-auto">
            <div className="h2 mb-2">By advertisement</div>
            <table className="table">
              <thead>
                <tr>
                  <th>Advt. No.</th>
                  <th>Title</th>
                  <th className="text-right">Applications</th>
                  <th className="text-right">Collected</th>
                  <th className="text-right">Outstanding</th>
                </tr>
              </thead>
              <tbody>
                {rep.byExam.map((e) => (
                  <tr key={e.examId}>
                    <td className="font-mono text-xs">{e.advtNo}</td>
                    <td>{e.title}</td>
                    <td className="text-right">{e.count}</td>
                    <td className="text-right">{inr(e.paid)}</td>
                    <td className="text-right">{inr(e.pending)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="card space-y-2">
            <div className="h2">Reconciliation</div>
            {!recon.unmatchedPayments.length && !recon.onlineWithoutPayment.length && <Alert kind="success">Gateway transactions and application fee records match.</Alert>}
            {recon.unmatchedPayments.length > 0 && (
              <>
                <Alert kind="warn">Captured gateway payments not recorded as the fee of their application (duplicate or late payments). Open the application to refund them.</Alert>
                <table className="table">
                  <thead>
                    <tr>
                      <th>Application</th>
                      <th>Gateway</th>
                      <th>Transaction</th>
                      <th>Amount</th>
                      <th>Paid</th>
                    </tr>
                  </thead>
                  <tbody>
                    {recon.unmatchedPayments.map((p) => (
                      <tr key={p._id}>
                        <td>
                          <Link className="link" to={`/admin/applications/${p.applicationId}`}>
                            {p.applicationNo}
                          </Link>
                        </td>
                        <td>{p.provider}</td>
                        <td className="font-mono text-xs">{p.paymentId}</td>
                        <td>{inr(p.amount)}</td>
                        <td>{fmtDateTime(p.paidAt)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </>
            )}
            {recon.onlineWithoutPayment.length > 0 && (
              <>
                <Alert kind="warn">Applications marked paid online without a matching captured gateway transaction.</Alert>
                <ul className="list-inside list-disc text-sm">
                  {recon.onlineWithoutPayment.map((a) => (
                    <li key={a._id}>
                      <Link className="link" to={`/admin/applications/${a._id}`}>
                        {a.applicationNo}
                      </Link>{' '}
                      – ref {a.paymentRef}, {inr(a.feeAmount)}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>
        </>
      )}
      <div className="card space-y-3">
        <div className="h2">Import bank challan file</div>
        <p className="text-sm text-slate-600">
          CSV with a header row: <code>challanNo,amount,bankRef,paidDate</code> (date as DD/MM/YYYY or YYYY-MM-DD). Rows whose challan number and amount match a pending fee are marked paid. Run a check first to see what will change.
        </p>
        <input type="file" accept=".csv,text/csv" onChange={(e) => {
            setFile(e.target.files?.[0] || null);
            setImp(null);
          }} />
        <div className="flex gap-2">
          <button className="btn-secondary" disabled={!file || busy} onClick={() => runImport(true)}>
            Check file
          </button>
          <button className="btn-success" disabled={!file || busy || !imp?.dryRun} onClick={() => window.confirm('Mark the matching challans paid?') && runImport(false)}>
            Import and mark paid
          </button>
        </div>
        {imp && (
          <div className="space-y-2">
            <Alert kind={imp.dryRun ? 'warn' : 'success'}>
              {imp.dryRun ? 'Check only, nothing changed. ' : 'Imported. '}
              {imp.total} row(s): {Object.entries(imp.summary).map(([k, n]) => `${RESULT_LABELS[k] || k}: ${n}`).join(' · ')}
            </Alert>
            <div className="max-h-72 overflow-y-auto">
              <table className="table">
                <thead>
                  <tr>
                    <th>Line</th>
                    <th>Challan No.</th>
                    <th>Amount</th>
                    <th>Bank ref.</th>
                    <th>Result</th>
                  </tr>
                </thead>
                <tbody>
                  {imp.results.map((r) => (
                    <tr key={r.line}>
                      <td>{r.line}</td>
                      <td className="font-mono text-xs">{r.challanNo}</td>
                      <td>{r.amount}</td>
                      <td className="font-mono text-xs">{r.bankRef}</td>
                      <td className={r.result === 'paid' ? 'text-emerald-700' : 'text-slate-600'}>{RESULT_LABELS[r.result ?? ''] || r.result}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
