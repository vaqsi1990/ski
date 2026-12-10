import { NextResponse } from 'next/server';

const GUDUARI_LAT = 42.4779;
const GUDUARI_LON = 44.4796;

interface OpenMeteoCurrent {
  temperature_2m?: number;
  apparent_temperature?: number;
  relative_humidity_2m?: number;
  wind_speed_10m?: number;
  weather_code?: number;
}

interface OpenMeteoResponse {
  current?: OpenMeteoCurrent;
}

function mapWmoCode(code?: number): { text: string; category: string } {
  if (code === 0) return { text: 'Clear sky', category: 'clear' };
  if (code === 1 || code === 2) return { text: 'Partly cloudy', category: 'partly-cloudy' };
  if (code === 3) return { text: 'Overcast', category: 'cloudy' };
  if (code === 45 || code === 48) return { text: 'Fog', category: 'fog' };
  if (code === 51 || code === 53 || code === 55 || code === 56 || code === 57) {
    return { text: 'Drizzle', category: 'rain' };
  }
  if (
    code === 61 ||
    code === 63 ||
    code === 65 ||
    code === 66 ||
    code === 67 ||
    code === 80 ||
    code === 81 ||
    code === 82
  ) {
    return { text: 'Rain', category: 'rain' };
  }
  if (
    code === 71 ||
    code === 73 ||
    code === 75 ||
    code === 77 ||
    code === 85 ||
    code === 86
  ) {
    return { text: 'Snowfall', category: 'snow' };
  }
  if (code === 95 || code === 96 || code === 99) {
    return { text: 'Thunderstorm', category: 'storm' };
  }
  return { text: 'Cloudy', category: 'cloudy' };
}

export async function GET() {
  const apiKey = process.env.WEATHERAPI_KEY;

  if (apiKey) {
    try {
      const url = `https://api.weatherapi.com/v1/current.json?key=${apiKey}&q=${GUDUARI_LAT},${GUDUARI_LON}&aqi=no`;
      const res = await fetch(url, { next: { revalidate: 600 } });
      if (res.ok) {
        const data = await res.json();
        return NextResponse.json(data, {
          headers: {
            'Cache-Control': 'public, s-maxage=600, stale-while-revalidate=1800',
          },
        });
      }
    } catch (error) {
      console.error('WeatherAPI fallback triggered:', error);
    }
  }

  try {
    const openMeteoUrl = `https://api.open-meteo.com/v1/forecast?latitude=${GUDUARI_LAT}&longitude=${GUDUARI_LON}&current=temperature_2m,apparent_temperature,relative_humidity_2m,wind_speed_10m,weather_code&timezone=Asia%2FTbilisi`;
    const res = await fetch(openMeteoUrl, { next: { revalidate: 600 } });

    if (!res.ok) {
      const text = await res.text();
      return NextResponse.json(
        { error: text || 'Failed to fetch weather' },
        { status: res.status }
      );
    }

    const raw = (await res.json()) as OpenMeteoResponse;
    const current = raw?.current;
    if (!current) {
      return NextResponse.json(
        { error: 'Invalid weather response' },
        { status: 502 }
      );
    }

    const { text, category } = mapWmoCode(current.weather_code);

    return NextResponse.json(
      {
        location: { name: 'Gudauri' },
        current: {
          temp_c: current.temperature_2m ?? 0,
          feelslike_c: current.apparent_temperature ?? current.temperature_2m ?? 0,
          humidity: current.relative_humidity_2m ?? 0,
          wind_kph: current.wind_speed_10m ?? 0,
          condition: {
            text,
            icon: '',
            category,
          },
        },
      },
      {
        headers: {
          'Cache-Control': 'public, s-maxage=600, stale-while-revalidate=1800',
        },
      }
    );
  } catch (error) {
    console.error('Open-Meteo fetch error:', error);
    return NextResponse.json(
      { error: 'Unable to fetch Gudauri weather' },
      { status: 502 }
    );
  }
}
