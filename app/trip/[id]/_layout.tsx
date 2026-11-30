import { routeStackScreenOptions } from "@/lib/routeStackOptions";
import { Stack } from "expo-router";

/**
 * Nested trip stack so /trip/:id/operations/* mounts the expense screens
 * instead of falling through to trip detail (index).
 */
export default function TripIdLayout() {
  return (
    <Stack screenOptions={routeStackScreenOptions}>
      <Stack.Screen name="index" />
      <Stack.Screen name="assignment" />
      <Stack.Screen name="verification" />
      <Stack.Screen name="operations" />
    </Stack>
  );
}
