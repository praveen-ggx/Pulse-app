import {
  isPendingGooglePlace,
  resetPlacesProviderCooldownsForTests,
  resetPlacesSearchMemoryForTests,
  resolvePlaceSelection,
  searchPlacesInIndia,
  setGooglePauseMsForTests,
} from '@/lib/placesService';

const json = (body: unknown, ok = true, status = 200) =>
  Promise.resolve({ ok, status, json: () => Promise.resolve(body) } as Response);

const AUTOCOMPLETE = {
  suggestions: [
    {
      placePrediction: {
        placeId: 'ChIJmadhavaram',
        text: { text: 'Madhavaram, Chennai, Tamil Nadu, India' },
        structuredFormat: {
          mainText: { text: 'Madhavaram' },
          secondaryText: { text: 'Chennai, Tamil Nadu, India' },
        },
      },
    },
  ],
};

const DETAILS = {
  formattedAddress: 'Madhavaram, Chennai, Tamil Nadu, India',
  location: { latitude: 13.1487898, longitude: 80.2305586 },
  addressComponents: [
    { longText: 'Madhavaram', types: ['sublocality_level_1', 'sublocality'] },
    { longText: 'Chennai', types: ['locality'] },
    { longText: 'Tiruvallur', types: ['administrative_area_level_3'] },
    { longText: 'Tamil Nadu', types: ['administrative_area_level_1'] },
    { longText: '600060', types: ['postal_code'] },
  ],
};

describe('Google Places API (New) search', () => {
  const originalFetch = global.fetch;
  const originalMapbox = process.env.EXPO_PUBLIC_MAPBOX_TOKEN;
  const originalGoogle = process.env.EXPO_PUBLIC_GOOGLE_PLACES_API_KEY;
  const originalGoogleMaps = process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY;

  beforeEach(() => {
    resetPlacesSearchMemoryForTests();
    resetPlacesProviderCooldownsForTests();
    setGooglePauseMsForTests(0);
    process.env.EXPO_PUBLIC_MAPBOX_TOKEN = 'test-mapbox-token';
    process.env.EXPO_PUBLIC_GOOGLE_PLACES_API_KEY = 'test-google-key';
    delete process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY;
  });

  afterEach(() => {
    global.fetch = originalFetch;
    if (originalMapbox === undefined) delete process.env.EXPO_PUBLIC_MAPBOX_TOKEN;
    else process.env.EXPO_PUBLIC_MAPBOX_TOKEN = originalMapbox;
    if (originalGoogle === undefined) delete process.env.EXPO_PUBLIC_GOOGLE_PLACES_API_KEY;
    else process.env.EXPO_PUBLIC_GOOGLE_PLACES_API_KEY = originalGoogle;
    if (originalGoogleMaps === undefined) delete process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY;
    else process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY = originalGoogleMaps;
  });

  it('uses Google when Mapbox has nothing, with no per-result detail calls while typing', async () => {
    const fetchMock = jest.fn((url: string) =>
      url.includes('places:autocomplete') ? json(AUTOCOMPLETE) : json({ features: [] }),
    );
    global.fetch = fetchMock as unknown as typeof fetch;

    const results = await searchPlacesInIndia('Madhavaram');
    expect(results[0].displayName).toBe('Madhavaram, Chennai, Tamil Nadu, India');
    expect(isPendingGooglePlace(results[0])).toBe(true);
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(String(fetchMock.mock.calls[0][0])).toContain('api.mapbox.com');
    expect(String(fetchMock.mock.calls[1][0])).toContain('places.googleapis.com/v1/places:autocomplete');
  });

  it('does not call Google when Mapbox finds the place', async () => {
    const fetchMock = jest.fn((url: string) =>
      url.includes('places.googleapis.com')
        ? json(AUTOCOMPLETE)
        : json({
            features: [
              {
                id: 'mb1',
                text: 'Madhavaram',
                place_name: 'Madhavaram, Chennai, Tamil Nadu, India',
                place_type: ['locality'],
                center: [80.23, 13.148],
                context: [],
              },
            ],
          }),
    );
    global.fetch = fetchMock as unknown as typeof fetch;
    const results = await searchPlacesInIndia('Madhavaram');
    expect(results[0].placeId).toBe('mb1');
    expect(fetchMock.mock.calls.some(([u]) => String(u).includes('googleapis'))).toBe(false);
  });

  it('asks Google too when Mapbox only has street addresses, Google first', async () => {
    const fetchMock = jest.fn((url: string) =>
      url.includes('places:autocomplete')
        ? json(AUTOCOMPLETE)
        : json({
            features: [
              {
                id: 'address.1',
                text: 'Alipiri Road',
                place_name: 'Alipiri Road, Tirupati, 517504, India',
                place_type: ['address'],
                center: [79.41, 13.64],
                context: [{ id: 'locality.1', text: 'Srinivasa Nagar' }],
              },
            ],
          }),
    );
    global.fetch = fetchMock as unknown as typeof fetch;
    const results = await searchPlacesInIndia('allipiri');
    expect(isPendingGooglePlace(results[0])).toBe(true);
    expect(results[results.length - 1].placeId).toBe('address.1');
    expect(fetchMock.mock.calls.some(([u]) => String(u).includes('places:autocomplete'))).toBe(true);
  });

  it('asks Google when the only Mapbox area is a different name (Alipiri vs Ulipiri)', async () => {
    const fetchMock = jest.fn((url: string) =>
      url.includes('places:autocomplete')
        ? json(AUTOCOMPLETE)
        : json({
            features: [
              {
                id: 'address.1',
                text: 'Alipiri Road',
                place_name: 'Alipiri Road, Tirupati, 517504, India',
                place_type: ['address'],
                center: [79.41, 13.64],
                context: [],
              },
              {
                id: 'locality.9',
                text: 'Ulipiri',
                place_name: 'Ulipiri, Komarada, Andhra Pradesh, India',
                place_type: ['locality'],
                center: [83.4, 18.8],
                context: [],
              },
            ],
          }),
    );
    global.fetch = fetchMock as unknown as typeof fetch;
    const results = await searchPlacesInIndia('Alipiri');
    expect(isPendingGooglePlace(results[0])).toBe(true);
    expect(results.map((r) => r.placeId)).toEqual(
      expect.arrayContaining(['address.1', 'locality.9']),
    );
  });

  it('keeps Mapbox street results when Google has nothing', async () => {
    global.fetch = jest.fn((url: string) =>
      url.includes('places:autocomplete')
        ? json({ suggestions: [] })
        : json({
            features: [
              {
                id: 'address.1',
                text: 'Alipiri Road',
                place_name: 'Alipiri Road, Tirupati, 517504, India',
                place_type: ['address'],
                center: [79.41, 13.64],
                context: [],
              },
            ],
          }),
    ) as unknown as typeof fetch;
    const results = await searchPlacesInIndia('allipiri');
    expect(results.map((r) => r.placeId)).toEqual(['address.1']);
  });

  it('reads the key from EXPO_PUBLIC_GOOGLE_MAPS_API_KEY', async () => {
    delete process.env.EXPO_PUBLIC_GOOGLE_PLACES_API_KEY;
    process.env.EXPO_PUBLIC_GOOGLE_MAPS_API_KEY = 'maps-key';
    const fetchMock = jest.fn((url: string) =>
      url.includes('places:autocomplete') ? json(AUTOCOMPLETE) : json({ features: [] }),
    );
    global.fetch = fetchMock as unknown as typeof fetch;
    const results = await searchPlacesInIndia('Madhavaram');
    expect(isPendingGooglePlace(results[0])).toBe(true);
    const googleCall = fetchMock.mock.calls.find(([u]) => String(u).includes('googleapis'));
    expect((googleCall?.[1]?.headers as Record<string, string>)['X-Goog-Api-Key']).toBe('maps-key');
  });

  it('skips Google once the per-device cap is used up', async () => {
    delete process.env.EXPO_PUBLIC_MAPBOX_TOKEN;
    const fetchMock = jest.fn((url: string) =>
      url.includes('places:autocomplete') ? json({ suggestions: [] }) : json([]),
    );
    global.fetch = fetchMock as unknown as typeof fetch;
    for (let i = 0; i < 25; i++) {
      resetPlacesProviderCooldownsForTests();
      await searchPlacesInIndia(`Nowhere place ${i}`);
    }
    const googleCalls = fetchMock.mock.calls.filter(([u]) => String(u).includes('googleapis'));
    expect(googleCalls).toHaveLength(20);
  });

  it('picking a Google result fetches its exact location and Google area names', async () => {
    global.fetch = jest.fn((url: string) =>
      url.includes('places:autocomplete') ? json(AUTOCOMPLETE) : json(DETAILS),
    ) as unknown as typeof fetch;

    const [hit] = await searchPlacesInIndia('Madhavaram');
    const picked = await resolvePlaceSelection(hit);
    expect(picked.lat).toBeCloseTo(13.14879);
    expect(picked.lon).toBeCloseTo(80.23056);
    expect(picked.locality).toBe('Madhavaram');
    expect(picked.city).toBe('Chennai');
    expect(picked.state).toBe('Tamil Nadu');
    expect(picked.pincode).toBe('600060');
    expect(picked.displayName).toBe('Madhavaram, Chennai, Tamil Nadu, India');
    expect(isPendingGooglePlace(picked)).toBe(false);
  });

  it('keeps the tapped Google name instead of the surrounding area', async () => {
    const poi = {
      suggestions: [
        {
          placePrediction: {
            placeId: 'ChIJalpiri',
            text: { text: 'alpiri medu, Royal Nagar, Tirupati, Andhra Pradesh, India' },
            structuredFormat: {
              mainText: { text: 'alpiri medu' },
              secondaryText: { text: 'Royal Nagar, Tirupati, Andhra Pradesh, India' },
            },
          },
        },
      ],
    };
    const details = {
      location: { latitude: 13.6289, longitude: 79.4191 },
      addressComponents: [
        { longText: 'Royal Nagar', types: ['sublocality_level_1', 'sublocality'] },
        { longText: 'Tirupati', types: ['locality'] },
        { longText: 'Andhra Pradesh', types: ['administrative_area_level_1'] },
        { longText: '517501', types: ['postal_code'] },
      ],
    };
    global.fetch = jest.fn((url: string) =>
      url.includes('places:autocomplete') ? json(poi) : url.includes('googleapis') ? json(details) : json({ features: [] }),
    ) as unknown as typeof fetch;
    const [hit] = await searchPlacesInIndia('alpiri');
    const picked = await resolvePlaceSelection(hit);
    expect(picked.locality).toBe('alpiri medu');
    expect(picked.city).toBe('Tirupati');
    expect(picked.pincode).toBe('517501');
  });

  it('falls back to Mapbox when Google details fail', async () => {
    global.fetch = jest.fn((url: string) => {
      if (url.includes('places:autocomplete')) return json(AUTOCOMPLETE);
      if (url.includes('places.googleapis.com')) return json({}, false, 403);
      return json({
        features: [
          {
            id: 'mb1',
            text: 'Madhavaram',
            place_name: 'Madhavaram, Chennai, Tamil Nadu, India',
            place_type: ['locality'],
            center: [80.23, 13.148],
            context: [{ id: 'region.1', text: 'Tamil Nadu' }],
          },
        ],
      });
    }) as unknown as typeof fetch;

    const [hit] = await searchPlacesInIndia('Madhavaram');
    resetPlacesProviderCooldownsForTests();
    const picked = await resolvePlaceSelection(hit);
    expect(picked.lat).toBeCloseTo(13.148);
    expect(picked.lon).toBeCloseTo(80.23);
  });

  it('returns Mapbox results even when Google is failing', async () => {
    global.fetch = jest.fn((url: string) =>
      url.includes('places.googleapis.com')
        ? json({}, false, 403)
        : json({
            features: [
              {
                id: 'mb1',
                text: 'Madhavaram',
                place_name: 'Madhavaram, Chennai, Tamil Nadu, India',
                place_type: ['locality'],
                center: [80.23, 13.148],
                context: [],
              },
            ],
          }),
    ) as unknown as typeof fetch;
    const results = await searchPlacesInIndia('Madhavaram');
    expect(results[0].lat).toBeCloseTo(13.148);
    expect(isPendingGooglePlace(results[0])).toBe(false);
  });

  it('does not ask Google for fewer than 4 letters', async () => {
    delete process.env.EXPO_PUBLIC_MAPBOX_TOKEN;
    const fetchMock = jest.fn(() => json([]));
    global.fetch = fetchMock as unknown as typeof fetch;
    await searchPlacesInIndia('Ali');
    expect(fetchMock.mock.calls.some(([u]) => String(u).includes('googleapis'))).toBe(false);
  });

  it('skips Google when typing continues during the pause', async () => {
    setGooglePauseMsForTests(50);
    delete process.env.EXPO_PUBLIC_MAPBOX_TOKEN;
    const fetchMock = jest.fn((url: string) =>
      url.includes('places:autocomplete') ? json(AUTOCOMPLETE) : json([]),
    );
    global.fetch = fetchMock as unknown as typeof fetch;
    const controller = new AbortController();
    const pending = searchPlacesInIndia('Alipir', { signal: controller.signal });
    controller.abort();
    await pending;
    expect(fetchMock.mock.calls.some(([u]) => String(u).includes('googleapis'))).toBe(false);
  });

  it('stops asking Google after 200 searches in a day on this device', async () => {
    delete process.env.EXPO_PUBLIC_MAPBOX_TOKEN;
    const fetchMock = jest.fn((url: string) =>
      url.includes('places:autocomplete') ? json({ suggestions: [] }) : json([]),
    );
    global.fetch = fetchMock as unknown as typeof fetch;
    const realNow = Date.now;
    let fakeNow = realNow();
    Date.now = () => fakeNow;
    try {
      for (let i = 0; i < 205; i++) {
        fakeNow += 61 * 1000; // past the per-minute cap and every cooldown
        await searchPlacesInIndia(`Nowhere daily ${i}`);
      }
    } finally {
      Date.now = realNow;
    }
    const googleCalls = fetchMock.mock.calls.filter(([u]) => String(u).includes('googleapis'));
    expect(googleCalls).toHaveLength(200);
  });

  it('non-Google results pass through unchanged', async () => {
    const place = { placeId: 'mb1', displayName: 'X, Tamil Nadu', lat: 13, lon: 80 };
    await expect(resolvePlaceSelection(place)).resolves.toBe(place);
  });
});
