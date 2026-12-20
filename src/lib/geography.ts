import { Country, State, type ICountry, type IState } from 'country-state-city';

export interface GlobalCountryOption {
  isoCode: string;
  name: string;
  lat: number;
  lng: number;
}

export interface GlobalStateOption {
  isoCode: string;
  name: string;
  countryCode: string;
  lat: number;
  lng: number;
}

function parseCoord(val: string | null | undefined, fallback: number): number {
  if (!val) return fallback;
  const parsed = Number(val);
  return Number.isFinite(parsed) ? parsed : fallback;
}

let cachedCountries: GlobalCountryOption[] | null = null;

export function getAllCountries(): GlobalCountryOption[] {
  if (cachedCountries) return cachedCountries;
  const raw: ICountry[] = Country.getAllCountries();
  cachedCountries = raw
    .map((c) => ({
      isoCode: c.isoCode,
      name: c.name,
      lat: parseCoord(c.latitude, 0),
      lng: parseCoord(c.longitude, 0),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
  return cachedCountries;
}

export function getStatesForCountry(countryIso: string): GlobalStateOption[] {
  if (!countryIso) return [];
  const countries = getAllCountries();
  const parent = countries.find((c) => c.isoCode === countryIso);
  const raw: IState[] = State.getStatesOfCountry(countryIso);
  return raw
    .map((s) => ({
      isoCode: s.isoCode,
      name: s.name,
      countryCode: s.countryCode,
      lat: parseCoord(s.latitude, parent?.lat ?? 0),
      lng: parseCoord(s.longitude, parent?.lng ?? 0),
    }))
    .sort((a, b) => a.name.localeCompare(b.name));
}

export function resolveGlobalLocation(
  countryIso: string,
  stateIso?: string
): { label: string; lat: number; lng: number } {
  const countries = getAllCountries();
  const country = countries.find((c) => c.isoCode === countryIso);
  if (!country) {
    return { label: 'Lagos, Nigeria', lat: 6.5244, lng: 3.3792 };
  }
  const states = getStatesForCountry(country.isoCode);
  const state = stateIso ? states.find((s) => s.isoCode === stateIso) : undefined;
  if (state) {
    return {
      label: `${state.name}, ${country.name}`,
      lat: state.lat,
      lng: state.lng,
    };
  }
  return {
    label: country.name,
    lat: country.lat,
    lng: country.lng,
  };
}
