import { NextRequest, NextResponse } from 'next/server';

interface GooglePlaceReview {
  author_name?: string;
  author_url?: string;
  profile_photo_url?: string;
  rating?: number;
  relative_time_description?: string;
  text?: string;
  time?: number;
}

interface GooglePlaceDetailsResponse {
  status?: string;
  error_message?: string;
  result?: {
    name?: string;
    url?: string;
    rating?: number;
    user_ratings_total?: number;
    reviews?: GooglePlaceReview[];
  };
}

export interface SerializedReview {
  id: string;
  authorName: string;
  authorUrl: string | null;
  profilePhotoUrl: string | null;
  rating: number;
  relativeTime: string;
  text: string;
  time: number;
}

const SUPPORTED_LOCALES = new Set(['en', 'ka', 'ru']);
const DEFAULT_MAPS_URL = 'https://maps.google.com/?cid=17433352051075563090';

function buildPlacesUrl(
  placeId: string,
  apiKey: string,
  sort: 'most_relevant' | 'newest',
  lang: string,
  noTranslations: boolean
): string {
  const url = new URL('https://maps.googleapis.com/maps/api/place/details/json');
  url.searchParams.set('place_id', placeId);
  url.searchParams.set('fields', 'name,url,rating,user_ratings_total,reviews');
  url.searchParams.set('reviews_sort', sort);
  url.searchParams.set('language', lang);
  if (noTranslations) {
    url.searchParams.set('reviews_no_translations', 'true');
  }
  url.searchParams.set('key', apiKey);
  return url.toString();
}

export async function GET(request: NextRequest) {
  const apiKey = process.env.GOOGLE_PLACES_API_KEY;
  const placeId = process.env.GOOGLE_PLACE_ID;

  if (!apiKey || !placeId) {
    return NextResponse.json(
      { error: 'Google Places configuration missing', reviews: [] },
      { status: 500 }
    );
  }

  const rawLocale = request.nextUrl.searchParams.get('locale') || 'en';
  const locale = SUPPORTED_LOCALES.has(rawLocale) ? rawLocale : 'en';

  const urls = [
    buildPlacesUrl(placeId, apiKey, 'most_relevant', locale, false),
    buildPlacesUrl(placeId, apiKey, 'newest', locale, false),
    buildPlacesUrl(placeId, apiKey, 'most_relevant', 'en', true),
    buildPlacesUrl(placeId, apiKey, 'most_relevant', 'ru', true),
    buildPlacesUrl(placeId, apiKey, 'most_relevant', 'ka', true),
  ];

  try {
    const responses = await Promise.all(
      urls.map(async (url) => {
        const res = await fetch(url, { next: { revalidate: 3600 } });
        if (!res.ok) {
          throw new Error(`Google Places HTTP ${res.status}`);
        }
        return (await res.json()) as GooglePlaceDetailsResponse;
      })
    );

    const primary = responses[0];
    if (primary.status !== 'OK' || !primary.result) {
      return NextResponse.json(
        {
          error: primary.error_message || primary.status || 'Places error',
          reviews: [],
        },
        { status: 502 }
      );
    }

    const seen = new Map<string, SerializedReview>();

    for (const payload of responses) {
      if (payload.status !== 'OK' || !payload.result?.reviews) continue;

      for (const rev of payload.result.reviews) {
        const cleanText = typeof rev.text === 'string' ? rev.text.trim() : '';
        const rating = rev.rating ?? 5;
        if (!cleanText || rating < 4) continue;

        const key = rev.author_url || `${rev.author_name || 'user'}_${rev.time || 0}`;
        if (seen.has(key)) continue;

        seen.set(key, {
          id: key,
          authorName: rev.author_name || 'Google User',
          authorUrl: rev.author_url || null,
          profilePhotoUrl: rev.profile_photo_url || null,
          rating,
          relativeTime: rev.relative_time_description || '',
          text: cleanText,
          time: rev.time || 0,
        });
      }
    }

    const reviews = Array.from(seen.values()).slice(0, 10);

    return NextResponse.json(
      {
        placeName: primary.result.name || 'Ski Rent Fanatic',
        rating: primary.result.rating ?? 4.9,
        totalReviews: primary.result.user_ratings_total ?? 0,
        googleMapsUrl: primary.result.url || DEFAULT_MAPS_URL,
        reviews,
      },
      {
        headers: {
          'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400',
        },
      }
    );
  } catch (error) {
    console.error('Failed to fetch Google reviews:', error);
    return NextResponse.json(
      { error: 'Failed to load reviews', reviews: [] },
      { status: 502 }
    );
  }
}
