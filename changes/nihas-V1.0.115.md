# nihas-V1.0.115

- Round started from V1 5b15f226d.
- Place search (indent, trip, client lanes/hubs, signup and every other place picker): Google Places is now a fallback — Mapbox first; Google also asked when Mapbox has no area/town whose name matches what was typed (e.g. "Alipiri" on Mapbox was only "Alipiri Road" streets labelled Srinivasa Nagar plus the village "Ulipiri") — Google hits then show first; then OpenStreetMap. Reads the key from `EXPO_PUBLIC_GOOGLE_MAPS_API_KEY` (old `EXPO_PUBLIC_GOOGLE_PLACES_API_KEY` still works). Google calls are capped at 20 per minute per device.
- Place search: picking a Google result keeps the name you tapped (e.g. "Alpiri Medu, Andhra Pradesh") instead of the surrounding area Google lists for it ("Royal Nagar"); city/state/PIN still filled from Google.
