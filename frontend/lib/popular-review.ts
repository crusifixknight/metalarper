import type { Review } from "@/lib/api";

/** Total stamp installations on a review; repeated stamps count every time. */
export function countReviewStamps(review: Review): number {
  return review.stamps.reduce((sum, stamp) => sum + stamp.count, 0);
}

/**
 * The most stamped active review of a game.
 *
 * Popularity is the total number of stamp installations, so the same user
 * installing a stamp several times counts every time. Deleted reviews and
 * reviews without stamps never win. Ties go to the earliest review, then to
 * the lower id, so the choice is stable between renders.
 */
export function getPopularReview(reviews: Review[]): Review | null {
  let popular: Review | null = null;
  let popularStamps = 0;

  for (const review of reviews) {
    if (review.is_deleted) {
      continue;
    }

    const stamps = countReviewStamps(review);
    if (stamps === 0) {
      continue;
    }

    if (
      popular === null ||
      stamps > popularStamps ||
      (stamps === popularStamps && isEarlier(review, popular))
    ) {
      popular = review;
      popularStamps = stamps;
    }
  }

  return popular;
}

function isEarlier(candidate: Review, current: Review): boolean {
  const candidateTime = Date.parse(candidate.created_at);
  const currentTime = Date.parse(current.created_at);

  if (candidateTime !== currentTime) {
    return candidateTime < currentTime;
  }

  return candidate.id < current.id;
}
