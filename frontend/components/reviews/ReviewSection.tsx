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

  const total = reviews.length;

  // The stamp catalog is optional: a failure hides the stamp button without
  // breaking the review list.
  let stamps: Stamp[] = [];

  try {
    stamps = await getStamps();
  } catch {
    stamps = [];
  }

  const average =
    total > 0
      ? reviews.reduce((sum, review) => sum + review.rating, 0) / total
      : null;
  const distribution = [5, 4, 3, 2, 1].map((stars) => ({
    stars,
    count: reviews.filter((review) => review.rating === stars).length,
  }));
  const ownReview = user
    ? (reviews.find((review) => review.author.id === user.id) ?? null)
    : null;

  return (
    <section id="reviews" className="mt-8 scroll-mt-20">
      <h2 className="mb-3 text-lg font-bold">Рецензии</h2>

      <div className="grid gap-6 md:grid-cols-[minmax(0,1fr)_240px]">
        <div className="order-2 space-y-4 md:order-1">
          {!user ? (
            <p className="rounded border border-gray-200 bg-gray-50 p-3 text-sm text-gray-600 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-400">
              Войдите, чтобы оставить рецензию — кнопка «Войти» в шапке.
            </p>
          ) : ownReview ? (
            <p className="rounded border border-gray-200 bg-gray-50 p-3 text-sm text-gray-600 dark:border-gray-800 dark:bg-gray-900 dark:text-gray-400">
              Вы уже оставили рецензию на эту игру. Её можно изменить или
              удалить ниже.
            </p>
          ) : (
            <div className="rounded border border-gray-200 p-4 dark:border-gray-800">
              <h3 className="mb-3 text-sm font-semibold">Оставить рецензию</h3>
              <ReviewForm slug={game.slug} />
            </div>
          )}

          {total > 0 ? (
            <ul className="space-y-3">
              {reviews.map((review) => (
                <li key={review.id}>
                  <ReviewCard
                    review={review}
                    slug={game.slug}
                    currentUserId={user?.id ?? null}
                    stamps={stamps}
                  />
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-gray-500 dark:text-gray-400">
              Рецензий пока нет. Станьте первым!
            </p>
          )}
        </div>

        <aside className="order-1 md:order-2">
          <ReviewSummary
            average={average}
            total={total}
            distribution={distribution}
          />
        </aside>
      </div>
    </section>
  );
}
