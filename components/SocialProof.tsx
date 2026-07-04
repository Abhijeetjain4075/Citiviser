"use client";
// components/SocialProof.tsx
// Animated counter strip — shows real venue/booking counts
// Airbnb "numbers" pattern: large number, small label, Hairline Gray dividers

import { useEffect, useState, useRef } from "react";

interface Props {
  venueCount:   number;
  bookingCount: number;
  cityCount?:   number;
}

function useCountUp(target: number, active: boolean, duration = 1200): number {
  // FIX (found during live-site audit): previously initialized at 0 and only
  // requested animating toward the real target once `active` (scroll-visible)
  // became true — meaning any crawler, bot, or no-JS/slow-JS client that
  // doesn't execute a full scroll+IntersectionObserver+requestAnimationFrame
  // cycle would see literal "0" as the permanent, real text content of the
  // page. Confirmed via direct fetch: the live site showed "0+ Verified
  // venues" and "0+ Cities targeted" to a non-browser fetch, undermining the
  // exact trust signal this component was built to provide. Fix: initial
  // state is now the real target value (correct content from first paint,
  // no JS required), and the count-up animation is purely a cosmetic replay
  // that fires only for users who scroll it into view with JS enabled.
  const [count, setCount] = useState(target);
  const rafRef = useRef<number>(0);
  const hasAnimated = useRef(false);

  useEffect(() => {
    if (!active || hasAnimated.current || target === 0) return;
    hasAnimated.current = true;
    setCount(0); // cosmetic reset, only after we know JS + visibility are active
    const start = performance.now();
    const tick  = (now: number) => {
      const elapsed  = now - start;
      const progress = Math.min(elapsed / duration, 1);
      const eased    = 1 - Math.pow(1 - progress, 3);
      setCount(Math.round(eased * target));
      if (progress < 1) rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafRef.current);
  }, [target, duration, active]);

  return count;
}

function Stat({ value, label, suffix = "" }: { value: number; label: string; suffix?: string }) {
  const ref       = useRef<HTMLDivElement>(null);
  const [vis, setVis] = useState(false);
  const count     = useCountUp(value, vis);

  useEffect(() => {
    const obs = new IntersectionObserver(
      ([entry]) => { if (entry.isIntersecting) setVis(true); },
      { threshold: 0.3 }
    );
    if (ref.current) obs.observe(ref.current);
    return () => obs.disconnect();
  }, []);

  return (
    <div ref={ref} className="text-center px-6 py-6">
      <p className="font-display font-black text-3xl md:text-4xl text-[#222222]">
        {count}{suffix}
      </p>
      <p className="text-sm text-[#6a6a6a] font-medium mt-1">{label}</p>
    </div>
  );
}

export default function SocialProof({ venueCount, bookingCount, cityCount = 40 }: Props) {
  // Don't render if no real data yet — avoids "0 venues" anti-trust signal
  if (venueCount === 0 && bookingCount === 0) return null;

  const stats = [
    ...(venueCount   > 0 ? [{ value: venueCount,   label: "Verified venues",     suffix: "+" }] : []),
    ...(bookingCount > 0 ? [{ value: bookingCount,  label: "Bookings confirmed",  suffix: "+" }] : []),
    { value: cityCount, label: "Cities targeted", suffix: "+" },
  ];

  return (
    <section
      className="border-y border-[#dddddd] bg-white"
      aria-label="Citiviser platform statistics"
    >
      <div className="max-w-5xl mx-auto">
        <div
          className={`grid divide-x divide-[#dddddd]`}
          style={{ gridTemplateColumns: `repeat(${stats.length}, 1fr)` }}
        >
          {stats.map(s => (
            <Stat key={s.label} value={s.value} label={s.label} suffix={s.suffix} />
          ))}
        </div>
      </div>
    </section>
  );
}
