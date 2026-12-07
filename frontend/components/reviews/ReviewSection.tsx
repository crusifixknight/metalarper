import ReviewCard from "@/components/reviews/ReviewCard";
import ReviewForm from "@/components/reviews/ReviewForm";
import ReviewSummary from "@/components/reviews/ReviewSummary";
import {
  ApiError,
  getGameReviews,
  getStamps,
  type Game,
  type Review,
  type Stamp,
} from "@/lib/api";
import { getPopularReview } from "@/lib/popular-review";
import { getAccessToken, getCurrentUser } from "@/lib/session";

/**
 * The authenticated read fills `stamps[].by_me`; if the access token is
 * rejected, fall back to the public list instead of hiding the reviews.
 */
async function loadReviews(
  slug: string,
  access: string | null,
): Promise<Review[]> {
  try {
    return await getGameReviews(slug, access);
  } catch (error) {
    if (access && error instanceof ApiError && error.status === 401) {
      return getGameReviews(slug);
    }

    throw error;
  }
}

/**
 * Reviews of one game: the form (or a sign-in hint), the list of reviews and
 * the per-star summary. Reading is public; writing requires an account.
 */
export default async function ReviewSection({ game }: { game: Game }) {
  const user = await getCurrentUser();
  const access = user ? await getAccessToken() : null;

  let reviews: Review[];

  try {
    reviews = await loadReviews(game.slug, access);
  } catch {
    return (
      <section id="reviews" className="mt-8 scroll-mt-20">
        <h2 className="mb-3 text-lg font-bold">Рецензии</h2>
        <p className="text-sm text-gray-500 dark:text-gray-400">
          Не удалось загрузить рецензии. Попробуйте обновить страницу позже.
        </p>
      </section>
    );
  }

  const activeReviews = reviews.filter((review) => !review.is_deleted);
  const activeTotal = activeReviews.length;

  // The stamp catalog is optional: a failure hides the stamp button without
  // breaking the review list.
  let stamps: Stamp[] = [];

  try {
    stamps = await getStamps();
  } catch {
    stamps = [];
  }

  const average =
    activeTotal > 0
      ? activeReviews.reduce((sum, review) => sum + review.rating, 0) /
        activeTotal
      : null;
  const distribution = [5, 4, 3, 2, 1].map((stars) => ({
    stars,
    count: activeReviews.filter((review) => review.rating === stars).length,
  }));
  const ownReview = user
    ? (reviews.find((review) => review.author.id === user.id) ?? null)
    : null;
  const isBlocked = user?.is_blocked === true;
  const isModerator = user?.is_moderator === true;

  // The most stamped review is shown on its own above the list. Reviews are
  // already collected from every page, so no extra request is needed.
  const popularReview = getPopularReview(reviews);
  const regularReviews = popularReview
    ? reviews.filter((review) => review.id !== popularReview.id)
    : reviews;

  return (
    <section id="reviews" className="mt-8 scroll-mt-20">
      <h2 className="mb-3 text-lg font-bold">Рецензии</h2>

      {popularReview && (
        <div className="mb-4">
          <ReviewCard
            review={popularReview}
            slug={game.slug}
            currentUserId={user?.id ?? null}
            isModerator={isModerator}
            isBlocked={isBlocked}
            stamps={stamps}
            isPopular
          />
        </div>
      )}

      <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_240px]">
        <div className="order-2 space-y-4 md:order-1">
          {!user ? (
            <p className="rounded border border-gray-200 bg-gray-50 p-3 text-sm text-gray-600 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-400">
              Войдите, чтобы оставить рецензию — кнопка «Войти» в шапке.
            </p>
          ) : isBlocked ? (
            <p className="rounded border border-amber-200 bg-amber-50 p-3 text-sm text-amber-900 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-200">
              Ваш профиль заблокирован модератором: оставлять рецензии, ответы и
              штампы нельзя. Причину смотрите на своей странице профиля.
            </p>
          ) : ownReview ? (
            <p className="rounded border border-gray-200 bg-gray-50 p-3 text-sm text-gray-600 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-400">
              {ownReview.is_deleted
                ? "Ваша рецензия на эту игру удалена модератором — причина указана ниже."
                : "Вы уже оставили рецензию на эту игру. Её можно изменить или удалить на этой странице."}
            </p>
          ) : (
            <div className="rounded border border-gray-200 p-4 dark:border-gray-800">
              <h3 className="mb-3 text-sm font-semibold">Оставить рецензию</h3>
              <ReviewForm slug={game.slug} />
            </div>
          )}

          {regularReviews.length > 0 ? (
            <ul className="space-y-3">
              {regularReviews.map((review) => (
                <li key={review.id}>
                  <ReviewCard
                    review={review}
                    slug={game.slug}
                    currentUserId={user?.id ?? null}
                    isModerator={isModerator}
                    isBlocked={isBlocked}
                    stamps={stamps}
                  />
                </li>
              ))}
            </ul>
          ) : reviews.length === 0 ? (
            <p className="text-sm text-gray-500 dark:text-gray-400">
              Рецензий пока нет. Станьте первым!
            </p>
          ) : (
            <p className="text-sm text-gray-500 dark:text-gray-400">
              Других рецензий пока нет.
            </p>
          )}
        </div>

        <aside className="order-1 md:order-2">
          <ReviewSummary
            average={average}
            total={activeTotal}
            distribution={distribution}
          />
        </aside>
      </div>
    </section>
  );
}
