import React, { useEffect, useRef } from 'react';

const floor2 = (n) => Math.floor(n * 100) / 100;

// Draws the flight curve + red plane. Reads the multiplier from the server clock
// every animation frame (no network per frame). `crash` freezes the plane and
// shows the fly-away state.
export default function AviatorCanvas({ snap, serverNow, crash }) {
  const canvasRef = useRef(null);
  const textRef = useRef(null);
  const subRef = useRef(null);
  const propsRef = useRef({ snap, serverNow, crash });
  propsRef.current = { snap, serverNow, crash };

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    let raf, w = 0, h = 0, flyAway = 0;

    function resize() {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      w = canvas.clientWidth; h = canvas.clientHeight;
      canvas.width = w * dpr; canvas.height = h * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
    resize();
    window.addEventListener('resize', resize);

    function drawPlane(x, y, angle, color) {
      ctx.save(); ctx.translate(x, y); ctx.rotate(angle);
      ctx.fillStyle = color; ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 1;
      ctx.beginPath(); // fuselage
      ctx.moveTo(22, 0); ctx.quadraticCurveTo(10, -6, -16, -4); ctx.lineTo(-20, -9);
      ctx.lineTo(-14, -9); ctx.lineTo(-10, -4); ctx.lineTo(-18, 0);
      ctx.lineTo(-10, 4); ctx.lineTo(-14, 9); ctx.lineTo(-20, 9); ctx.lineTo(-16, 4);
      ctx.quadraticCurveTo(10, 6, 22, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.beginPath(); // wing
      ctx.moveTo(4, 0); ctx.lineTo(-8, -17); ctx.lineTo(-13, -17); ctx.lineTo(-8, 0);
      ctx.lineTo(-13, 17); ctx.lineTo(-8, 17); ctx.closePath(); ctx.fill();
      ctx.restore();
    }

    function frame() {
      const { snap, serverNow, crash } = propsRef.current;
      const r = snap?.round;
      ctx.clearRect(0, 0, w, h);

      // Faint grid
      ctx.strokeStyle = 'rgba(255,255,255,0.05)'; ctx.lineWidth = 1;
      for (let i = 1; i < 5; i++) { ctx.beginPath(); ctx.moveTo(0, (h / 5) * i); ctx.lineTo(w, (h / 5) * i); ctx.stroke(); }

      let mult = 1, elapsed = 0, flying = false;
      if (r) {
        const t = (serverNow() - new Date(r.betting_ends_at).getTime()) / 1000;
        if (r.phase === 'flying' && t > 0) {
          flying = true; elapsed = t;
          mult = Math.min(floor2(Math.exp(r.growth_rate * t)), 1e6);
        }
      }
      const crashed = !!crash && !flying;
      if (crashed) { mult = crash.multiplier; elapsed = Math.log(mult) / (crash.growth_rate || 0.06); }

      if (flying || crashed) {
        const padL = 14, padB = 22, padR = 54, padT = 18;
        const xMax = Math.max(8, elapsed * 1.12), yMax = Math.max(2, mult * 1.18);
        const X = (t) => padL + (t / xMax) * (w - padL - padR);
        const Y = (m) => h - padB - ((m - 1) / (yMax - 1)) * (h - padB - padT);
        const g = (crash?.growth_rate) || r?.growth_rate || 0.06;
        const steps = 48;
        ctx.beginPath(); ctx.moveTo(X(0), Y(1));
        for (let i = 1; i <= steps; i++) { const t = (elapsed * i) / steps; ctx.lineTo(X(t), Y(Math.exp(g * t))); }
        const px = X(elapsed), py = Y(mult);
        const grad = ctx.createLinearGradient(0, py, 0, h);
        grad.addColorStop(0, crashed ? 'rgba(120,120,120,0.30)' : 'rgba(239,68,68,0.35)'); grad.addColorStop(1, 'rgba(239,68,68,0)');
        ctx.lineTo(px, h - padB); ctx.lineTo(X(0), h - padB); ctx.closePath(); ctx.fillStyle = grad; ctx.fill();
        ctx.beginPath(); ctx.moveTo(X(0), Y(1));
        for (let i = 1; i <= steps; i++) { const t = (elapsed * i) / steps; ctx.lineTo(X(t), Y(Math.exp(g * t))); }
        ctx.strokeStyle = crashed ? '#71717a' : '#ef4444'; ctx.lineWidth = 3; ctx.stroke();

        const slope = g * Math.exp(g * elapsed) * ((h - padB - padT) / (yMax - 1)) / ((w - padL - padR) / xMax);
        const angle = -Math.atan(slope) * 0.9;
        if (crashed) { flyAway = Math.min(flyAway + 18, w); drawPlane(px + flyAway, py - flyAway * 0.35, angle, 'rgba(113,113,122,0.9)'); }
        else { flyAway = 0; drawPlane(px, py, angle, '#ef4444'); }
      } else {
        flyAway = 0;
        // Waiting / betting: plane parked at lower-left
        drawPlane(46, h - 36, -0.2, '#ef4444');
      }

      // Overlay text
      if (textRef.current) {
        let main = '', sub = '', color = '#fff';
        if (!r) { main = '…'; }
        else if (flying) { main = `${mult.toFixed(2)}x`; }
        else if (crashed) { main = `${mult.toFixed(2)}x`; sub = 'FLEW AWAY'; color = '#ef4444'; }
        else if (r.phase === 'betting') {
          const left = Math.max(0, (new Date(r.betting_ends_at).getTime() - serverNow()) / 1000);
          main = `${left.toFixed(1)}s`; sub = 'PLACE YOUR BETS'; color = '#fbbf24';
        } else { main = '…'; sub = 'NEXT ROUND SOON'; color = '#9ca3af'; }
        textRef.current.textContent = main; textRef.current.style.color = color;
        if (subRef.current) { subRef.current.textContent = sub; subRef.current.style.color = color; }
      }
      raf = requestAnimationFrame(frame);
    }
    raf = requestAnimationFrame(frame);
    return () => { cancelAnimationFrame(raf); window.removeEventListener('resize', resize); };
  }, []);

  return (
    <div className="relative w-full rounded-2xl overflow-hidden bg-gradient-to-b from-zinc-900 to-black border border-zinc-800" style={{ height: 230 }}>
      <canvas ref={canvasRef} className="absolute inset-0 w-full h-full" />
      <div className="absolute inset-0 flex flex-col items-center justify-center pointer-events-none">
        <span ref={textRef} className="text-5xl font-black tabular-nums" style={{ textShadow: '0 2px 12px rgba(0,0,0,0.8)' }} />
        <span ref={subRef} className="text-xs font-extrabold tracking-widest mt-1" />
      </div>
    </div>
  );
}
