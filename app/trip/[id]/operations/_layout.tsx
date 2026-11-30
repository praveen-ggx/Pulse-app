import { routeStackScreenOptions } from "@/lib/routeStackOptions";
import { Stack } from "expo-router";

export default function TripOperationsLayout() {
  return (
    <Stack screenOptions={routeStackScreenOptions}>
      <Stack.Screen name="other" />
      <Stack.Screen name="launcher" />
      <Stack.Screen name="fuel" />
      <Stack.Screen name="toll" />
      <Stack.Screen name="expenses" />
    </Stack>
  );
}
