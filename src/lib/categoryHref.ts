/** Build tv.movie.af-style category URLs for «مشاهده بیشتر». */

export type CategoryLinkOpts = {
  id: string;
  title: string;
  /** Content filter for the list page */
  kind?: "movie" | "series" | "mixed";
  sort?: string;
  genreIds?: string | number;
  genreSlugs?: string;
  minRating?: string | number;
  /** Which catalog API when kind is movie/series */
  catalog?: "movies" | "series";
};

export function categoryMoreHref(opts: CategoryLinkOpts): string {
  const q = new URLSearchParams();
  q.set("title", opts.title);
  if (opts.kind) q.set("kind", opts.kind);
  if (opts.sort) q.set("sort", opts.sort);
  if (opts.genreIds !== undefined && opts.genreIds !== "") {
    q.set("genre_ids", String(opts.genreIds));
  }
  if (opts.genreSlugs) q.set("genre_slugs", opts.genreSlugs);
  if (opts.minRating !== undefined && opts.minRating !== "") {
    q.set("min_rating", String(opts.minRating));
  }
  if (opts.catalog) q.set("catalog", opts.catalog);
  return `#/home/category/${encodeURIComponent(opts.id)}?${q.toString()}`;
}
