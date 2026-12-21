'use client';
export default function Oops({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="card">
      <h1>This page did not load</h1>
      <p>Check the connection, then try again. Nothing you saved has been lost.</p>
      <button className="btn" onClick={reset}>
        Try again
      </button>
    </div>
  );
}
