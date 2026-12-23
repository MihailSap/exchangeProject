export function subscribeReviews(listener: () => void) {
  window.addEventListener("exchange:reviews", listener);

  return () => window.removeEventListener("exchange:reviews", listener);
}
