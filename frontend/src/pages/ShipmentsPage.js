import React, { useEffect, useState } from 'react';
import ShipmentsTable from '../components/ShipmentsTable';
import ShipmentFilters from '../components/ShipmentFilters';
import LoadingSpinner from '../components/LoadingSpinner';
import PaginationControls from '../components/PaginationControls';
import api from '../services/api';

const PAGE_SIZE = 20;

function ShipmentsPage() {
  // null until the first page arrives
  const [shipments, setShipments] = useState(null);
  const [status, setStatus] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);

  useEffect(() => {
    let isCancelled = false;
    async function fetchData() {
      setLoading(true);
      setError(null);
      try {
        const response = await api.get('/shipments', {
          // axios leaves out undefined values, so "All" sends no status
          params: { page, limit: PAGE_SIZE, status: status || undefined }
        });
        if (isCancelled) return;
        const data = response.data;
        setShipments(data.items || []);
        setTotal(data.total || 0);
      } catch (err) {
        if (isCancelled) return;
        setError('Failed to load shipments');
      } finally {
        if (!isCancelled) {
          setLoading(false);
        }
      }
    }

    fetchData();
    return () => {
      isCancelled = true;
    };
  }, [page, status]);

  const handleStatusChange = (newStatus) => {
    setStatus(newStatus);
    // The current page number may not exist in the new filter's results.
    setPage(1);
  };

  return (
    <div>
      <h2>Shipments</h2>
      <ShipmentFilters status={status} onStatusChange={handleStatusChange} />
      {loading && !shipments && <LoadingSpinner />}
      {error && <div style={{ color: 'red' }}>{error}</div>}
      {shipments && (
        <>
          {/* Keep the previous rows, dimmed, while the next page loads. */}
          {!error && (
            <div aria-busy={loading} style={{ opacity: loading ? 0.5 : 1 }}>
              <ShipmentsTable shipments={shipments} />
            </div>
          )}
          <PaginationControls
            page={page}
            total={total}
            limit={PAGE_SIZE}
            onPageChange={setPage}
          />
        </>
      )}
    </div>
  );
}

export default ShipmentsPage;
