import { useCallback, useEffect, useState } from 'react'
import { adminFetch, formatDate } from './adminApi.js'
import { downloadCsv, Pagination, SheetLetters, StatCards } from './ui.jsx'

const PAGE_SIZE = 20
const EMPTY_DATA = {
  jobSubscribers: [],
  page: 1,
  totalPages: 1,
  total: 0,
  stats: { total: 0, paid: 0, pending: 0, revenuePaise: 0 },
}

function formatAmount(amountPaise, currency = 'INR') {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency,
    maximumFractionDigits: 0,
  }).format((Number(amountPaise) || 0) / 100)
}

export function JobSubscribersSection({ token, onAuthError }) {
  const [data, setData] = useState(EMPTY_DATA)
  const [q, setQ] = useState('')
  const [status, setStatus] = useState('all')
  const [sort, setSort] = useState('newest')
  const [from, setFrom] = useState('')
  const [to, setTo] = useState('')
  const [page, setPage] = useState(1)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState('')

  const load = useCallback(async () => {
    setLoading(true)
    try {
      const params = new URLSearchParams({
        q,
        status,
        sort,
        page: String(page),
        pageSize: String(PAGE_SIZE),
      })
      if (from) params.set('from', from)
      if (to) params.set('to', to)
      const result = await adminFetch(`/api/admin/job-subscribers?${params}`, { token })
      setData(result)
      setError('')
    } catch (requestError) {
      if (requestError.status === 401) onAuthError?.()
      else setError(requestError.message || 'Could not load job access users.')
    } finally {
      setLoading(false)
    }
  }, [from, onAuthError, page, q, sort, status, to, token])

  useEffect(() => {
    void load()
  }, [load])

  const rows = data.jobSubscribers || []
  const revenue = formatAmount(data.stats?.revenuePaise)

  return (
    <section className="td-section">
      <div className="td-section-head">
        <div>
          <h2>Job Page Subscribers</h2>
          <p className="td-muted">
            Job access accounts and payment details. Totals update with the selected filters.
          </p>
        </div>
        <div className="td-inline-actions">
          <button type="button" className="td-btn td-btn--ghost" onClick={() => void load()}>
            Refresh
          </button>
          <button
            type="button"
            className="td-btn td-btn--ghost"
            disabled={!rows.length}
            onClick={() => downloadCsv(
              `job-subscribers-page-${data.page || page}.csv`,
              [
                { label: 'Name', value: (row) => row.name },
                { label: 'Email', value: (row) => row.email },
                { label: 'Phone', value: (row) => row.phone },
                { label: 'Email verified', value: (row) => row.emailVerified ? 'Yes' : 'No' },
                { label: 'Payment status', value: (row) => row.status },
                { label: 'Amount', value: (row) => formatAmount(row.amountPaise, row.currency) },
                { label: 'Order ID', value: (row) => row.orderId },
                { label: 'Payment ID', value: (row) => row.paymentId },
                { label: 'Order created', value: (row) => formatDate(row.createdAt) },
                { label: 'Paid at', value: (row) => formatDate(row.paidAt) },
              ],
              rows,
            )}
          >
            Export this page
          </button>
        </div>
      </div>

      <StatCards
        items={[
          { label: 'Job access users', value: data.stats?.total ?? 0 },
          { label: 'Paid accounts', value: data.stats?.paid ?? 0 },
          { label: 'Pending payments', value: data.stats?.pending ?? 0 },
          { label: 'Paid revenue', value: revenue },
        ]}
      />

      <div className="td-filters">
        <input
          className="td-input"
          type="search"
          placeholder="Search name, email, phone, order or payment ID…"
          value={q}
          onChange={(event) => {
            setPage(1)
            setQ(event.target.value)
          }}
        />
        <select
          className="td-input"
          value={status}
          onChange={(event) => {
            setPage(1)
            setStatus(event.target.value)
          }}
        >
          <option value="all">All payment statuses</option>
          <option value="paid">Paid</option>
          <option value="pending">Pending</option>
        </select>
        <select
          className="td-input"
          value={sort}
          onChange={(event) => setSort(event.target.value)}
        >
          <option value="newest">Newest first</option>
          <option value="oldest">Oldest first</option>
          <option value="amount">Highest amount</option>
        </select>
        <input
          className="td-input"
          type="date"
          aria-label="From date"
          value={from}
          onChange={(event) => {
            setPage(1)
            setFrom(event.target.value)
          }}
        />
        <input
          className="td-input"
          type="date"
          aria-label="To date"
          value={to}
          onChange={(event) => {
            setPage(1)
            setTo(event.target.value)
          }}
        />
      </div>

      {error ? <p className="td-error" role="alert">{error}</p> : null}

      <div className="td-sheet-wrap">
        <table className="td-sheet">
          <thead>
            <SheetLetters count={9} />
            <tr>
              <th className="td-sheet-rownum" aria-label="Row" />
              <th className="td-sheet-sticky">Name</th>
              <th>Email</th>
              <th>Phone</th>
              <th>Access</th>
              <th>Amount</th>
              <th>Order ID</th>
              <th>Payment ID</th>
              <th>Order date</th>
              <th>Paid at</th>
            </tr>
          </thead>
          <tbody>
            {loading && !rows.length ? (
              <tr><td className="td-sheet-empty" colSpan={10}>Loading job access users…</td></tr>
            ) : null}
            {!loading && !rows.length ? (
              <tr><td className="td-sheet-empty" colSpan={10}>No job access users found.</td></tr>
            ) : null}
            {rows.map((row, index) => (
              <tr key={row.id}>
                <td className="td-sheet-rownum">{((data.page || page) - 1) * PAGE_SIZE + index + 1}</td>
                <td className="td-sheet-sticky"><strong>{row.name || '—'}</strong></td>
                <td>{row.email || '—'}</td>
                <td className="td-sheet-mono">{row.phone || '—'}</td>
                <td>
                  <span className={`td-status ${row.status === 'paid' ? 'td-status--converted' : 'td-status--not_interested'}`}>
                    {row.status === 'paid' ? 'Paid' : 'Pending'}
                  </span>
                </td>
                <td>{formatAmount(row.amountPaise, row.currency)}</td>
                <td className="td-sheet-mono">{row.orderId || '—'}</td>
                <td className="td-sheet-mono">{row.paymentId || '—'}</td>
                <td>{formatDate(row.createdAt)}</td>
                <td>{formatDate(row.paidAt)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      <div className="td-sheet-foot">
        <span>{data.total || 0} job access users</span>
        <Pagination
          page={data.page || page}
          totalPages={data.totalPages || 1}
          onChange={setPage}
        />
      </div>
      {loading && rows.length ? <p className="td-muted">Refreshing…</p> : null}
    </section>
  )
}
