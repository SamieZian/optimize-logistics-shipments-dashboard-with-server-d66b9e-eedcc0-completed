import React, { useEffect, useState } from 'react';
import ShipmentsTable from '../components/ShipmentsTable';
import ShipmentFilters from '../components/ShipmentFilters';
import LoadingSpinner from '../components/LoadingSpinner';
import PaginationControls from '../components/PaginationControls';
import api from '../services/api';

const PAGE_SIZE = 20;
// Loads quicker than this show no loading state, so fast paging doesn't blink.
const SLOW_AFTER_MS = 200;

function ShipmentsPage() {
  // null when there are no rows to show: before the first load, or after a failure
  const [shipments, setShipments] = useState(null);
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(true);
  const [slow, setSlow] = useState(false);
  const [error, setError] = useState(null);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [attempt, setAttempt] = useState(0); // changing this retries the request

  useEffect(() => {
    // Cancels the request if the user moves on before it finishes.
    const controller = new AbortController();
    const slowTimer = setTimeout(() => setSlow(true), SLOW_AFTER_MS);

    async function fetchData() {
      setLoading(true);
      setSlow(false);
      setError(null);
      try {
        const response = await api.get('/shipments', {
          // axios leaves out undefined values, so "All" sends no status
          params: { page, limit: PAGE_SIZE, status: status || undefined },
          signal: controller.signal
        });
        if (controller.signal.aborted) return;
        const data = response.data;
        setShipments(data.items || []);
        setTotal(data.total || 0);
      } catch (err) {
        if (controller.signal.aborted) return;
        setShipments(null);
        setError(
          err.code === 'ECONNABORTED'
            ? 'Loading shipments took too long.'
            : 'Failed to load shipments.'
        );
      } finally {
        if (!controller.signal.aborted) {
          clearTimeout(slowTimer);
          setLoading(false);
        }
      }
    }

    fetchData();
    return () => {
      controller.abort();
      clearTimeout(slowTimer);
    };
  }, [page, status, attempt]);

  const handleStatusChange = (newStatus) => {
    setStatus(newStatus);
    // The current page number may not exist in the new filter's results.
    setPage(1);
  };

  const showLoading = loading && (slow || !shipments);

  return (
    <div>
      <h2>Shipments</h2>
      <ShipmentFilters status={status} onStatusChange={handleStatusChange} />
      {/* Fixed height, so the table doesn't jump when a message appears. */}
      <div role="status" style={{ minHeight: '2rem' }}>
        {showLoading && <LoadingSpinner />}
        {error && (
          <span style={{ color: 'red' }}>
            {error}{' '}
            <button onClick={() => setAttempt((n) => n + 1)}>Retry</button>
          </span>
        )}
        {!loading && shipments && shipments.length === 0 && 'No shipments found.'}
      </div>
      {/* The previous rows stay, dimmed if slow, while the next page loads. */}
      {shipments && shipments.length > 0 && (
        <div aria-busy={loading} style={{ opacity: showLoading ? 0.5 : 1 }}>
          <ShipmentsTable shipments={shipments} />
        </div>
      )}
      {total > 0 && (
        <PaginationControls
          page={page}
          total={total}
          limit={PAGE_SIZE}
          onPageChange={setPage}
        />
      )}
    </div>
  );
}

export default ShipmentsPage;
