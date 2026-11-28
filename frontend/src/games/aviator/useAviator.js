import { useCallback, useEffect, useRef, useState } from 'react';
import { AVIATOR_STREAM_URL, getAviatorState, getAviatorMe } from '../../api';

// Live game state. The server is the source of truth: we receive snapshots over
// Server-Sent Events (≈4/s), fall back to polling if the stream drops, and the
// canvas interpolates between snapshots using the server's clock offset.
export default function useAviator(initData) {
  const [snap, setSnap] = useState(null);       // public game snapshot
  const [bets, setBets] = useState([]);         // public bets feed
  const [me, setMe] = useState(null);           // balance, my bets, stats, history, packs
  const [connected, setConnected] = useState(false);
  const offsetRef = useRef(0);                  // server time - local time
  const lastRoundRef = useRef(null);

  const serverNow = useCallback(() => Date.now() + offsetRef.current, []);

  const refreshMe = useCallback(async () => {
    if (!initData) return;
    try { const r = await getAviatorMe(initData); setMe(r.data); } catch { /* keep last */ }
  }, [initData]);

  const apply = useCallback((s) => {
    offsetRef.current = s.server_now - Date.now();
    setSnap(s);
    // New round id (or a crash we just saw) → refresh my bets / balance.
    if (s.round?.id !== lastRoundRef.current) { lastRoundRef.current = s.round?.id; refreshMe(); }
  }, [refreshMe]);

  useEffect(() => {
    let es, pollId, alive = true;
    const poll = () => getAviatorState().then(r => { if (alive) { apply(r.data); setBets(r.data.bets || []); } }).catch(() => {});

    function startPolling() { if (!pollId) { poll(); pollId = setInterval(poll, 700); } }
    function stopPolling() { clearInterval(pollId); pollId = null; }

    try {
      es = new EventSource(AVIATOR_STREAM_URL);
      es.addEventListener('state', e => { setConnected(true); stopPolling(); apply(JSON.parse(e.data)); });
      es.addEventListener('bets', e => setBets(JSON.parse(e.data) || []));
      es.onerror = () => { setConnected(false); startPolling(); };
    } catch { startPolling(); }

    refreshMe();
    const meId = setInterval(refreshMe, 8000);   // light resync of balance / my bets
    return () => { alive = false; es?.close(); stopPolling(); clearInterval(meId); };
  }, [apply, refreshMe]);

  return { snap, bets, me, setMe, connected, serverNow, refreshMe };
}
