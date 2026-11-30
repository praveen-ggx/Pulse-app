/**
 * Driver app layout (route group). When user has role=driver they land here after login.
 * Tabs: Dashboard, Trip, Trips, Earnings. Trip chat opens from trip detail (hidden route).
 * Not to be confused with app/driver/ which is for dispatchers (e.g. /driver/[id] = driver detail).
 */
import { AppLoadingSplash } from '@/components/AppLoadingSplash';
import { DriverInviteModalProvider } from '@/contexts/DriverInviteModalContext';
import { DriverTripOpsProvider } from '@/contexts/DriverTripOpsContext';
import { DriverTabBar } from '@/components/driver/DriverTabBar';
import { useAuth } from '@/contexts/AuthContext';
import { DriverAvatarProvider } from '@/contexts/DriverAvatarContext';
import { DriverThemeProvider } from '@/contexts/DriverThemeContext';
import { DriverCommunicationProvider } from '@/features/driver/communication';
import { DriverTripCompletedHost } from '@/features/driver/components/DriverTripCompletedModal';
import { DriverIncomingMessageProvider } from '@/features/chat/components/driver/DriverIncomingMessageHost';
import { DcoEmploymentConflictModal } from '@/features/drivers/components/DcoEmploymentConflictModal';
import { DcoApprovalPromptHost } from '@/features/driver/components/DcoApprovalPromptHost';
import { useDriverIndieOutboxFlush } from '@/features/driver-indie/hooks/useDriverIndieOutboxFlush';
import {
  consumePendingDriverInviteAfterAuth,
} from '@/lib/driverInviteDeepLink.util';
import { beginDriverPerfSession } from '@/lib/driverPerfMetrics';
import { syncAndInvalidateLinkedDrivers } from '@/lib/syncLinkedDriversForDriverHome';
import {
  hydrateDriverSignupSuccessFlag,
} from '@/lib/onboarding/businessSignupBranding.util';
import {
  PlusJakartaSans_400Regular,
  PlusJakartaSans_500Medium,
  PlusJakartaSans_600SemiBold,
  PlusJakartaSans_700Bold,
  PlusJakartaSans_800ExtraBold,
  useFonts as usePlusJakartaFonts,
} from '@expo-google-fonts/plus-jakarta-sans';
import { useQueryClient } from '@tanstack/react-query';
import { Redirect, Tabs } from 'expo-router';
import { DEFAULT_DISPATCHER_ROUTE } from '@/lib/routes';
import { useEffect, useRef, useState } from 'react';
import { Platform, StyleSheet } from 'react-native';

/** Wait for AuthContext DB profile merge before bouncing JWT-stale "user" roles. */
const WRONG_ROLE_HYDRATION_GRACE_MS = 2500;

function DriverTabsNavigator() {
  return (
    <Tabs
      backBehavior="history"
      tabBar={(props) => <DriverTabBar {...props} />}
      screenOptions={{
        headerShown: false,
        tabBarStyle: {
          position: 'absolute',
          backgroundColor: 'transparent',
          borderTopWidth: 0,
          elevation: 0,
          shadowOpacity: 0,
          bottom: 0,
          left: 0,
          right: 0,
        },
        tabBarBackground: () => null,
      }}
    >
      <Tabs.Screen name="index" options={{ title: 'Dashboard' }} />
      <Tabs.Screen name="stories" options={{ title: 'Loads', href: null }} />
      <Tabs.Screen name="control" options={{ title: 'Trip', href: null }} />
      <Tabs.Screen name="trip-history" options={{ title: 'Trips' }} />
      <Tabs.Screen name="wallet" options={{ title: 'Transactions' }} />
      {/*
        Deep-link / query-param screens: do NOT set href: null.
        On Expo web, href: null drops the route from the linking table so a
        cold open of /capture-payment?tripId=… or /receivable/:id remounts the
        first tab (Dashboard) instead of the target screen. Hide from the dock
        via custom DriverTabBar (TAB_CONFIG) + tabBarStyle display:none only.
        Same pattern as chat / add-client.
      */}
      <Tabs.Screen
        name="receivable"
        options={{
          title: 'Receivable',
          tabBarStyle: { display: 'none' },
        }}
      />
      <Tabs.Screen
        name="add-client"
        options={{
          title: 'Add client',
          tabBarStyle: { display: 'none' },
        }}
      />
      <Tabs.Screen
        name="capture-payment"
        options={{
          title: 'Capture payment',
          tabBarStyle: { display: 'none' },
        }}
      />
      <Tabs.Screen
        name="trip-expense"
        options={{
          title: 'Add expense',
          tabBarStyle: { display: 'none' },
        }}
      />
      <Tabs.Screen
        name="chat"
        options={{
          title: "Trip chat",
          tabBarStyle: { display: "none" },
        }}
      />

      {/* Hidden routes */}
      <Tabs.Screen name="notifications" options={{ title: 'Notifications', href: null }} />
      <Tabs.Screen
        name="profile"
        options={{
          title: 'Profile',
          href: null,
          tabBarStyle: { display: 'none' },
        }}
      />
      <Tabs.Screen
        name="level-progression"
        options={{
          title: 'Level progression',
          href: null,
          tabBarStyle: { display: 'none' },
        }}
      />
      <Tabs.Screen
        name="documents"
        options={{
          title: 'Documents',
          href: null,
          tabBarStyle: { display: 'none' },
        }}
      />
      <Tabs.Screen
        name="settings"
        options={{
          title: 'Settings',
          href: null,
          tabBarStyle: { display: 'none' },
        }}
      />
      <Tabs.Screen name="passbook" options={{ title: 'Passbook', href: null, tabBarStyle: { display: 'none' } }} />
      <Tabs.Screen name="salary-request" options={{ title: 'Salary Request', href: null, tabBarStyle: { display: 'none' } }} />
      <Tabs.Screen name="pending-earnings" options={{ title: 'Pending Earnings', href: null, tabBarStyle: { display: 'none' } }} />
      <Tabs.Screen name="expense-capture" options={{ title: 'Capture expense', href: null, tabBarStyle: { display: 'none' } }} />
      <Tabs.Screen name="general-expense" options={{ title: 'General expense', href: null, tabBarStyle: { display: 'none' } }} />
      <Tabs.Screen name="dco-status" options={{ title: 'DCO Status', href: null, tabBarStyle: { display: 'none' } }} />
      <Tabs.Screen name="assigned-vehicle" options={{ title: 'Assigned vehicle', href: null, tabBarStyle: { display: 'none' } }} />
      <Tabs.Screen name="my-fleet" options={{ title: 'My Fleet', href: null, tabBarStyle: { display: 'none' } }} />
      <Tabs.Screen name="available-loads" options={{ title: 'Market' }} />
      <Tabs.Screen name="my-bids" options={{ title: 'My Bids', href: null, tabBarStyle: { display: 'none' } }} />
      <Tabs.Screen name="market-awards" options={{ title: 'Awards', href: null, tabBarStyle: { display: 'none' } }} />
      <Tabs.Screen name="capacity-story" options={{ title: 'Capacity Story', href: null, tabBarStyle: { display: 'none' } }} />
      <Tabs.Screen name="commerce-mission" options={{ title: 'Delivery mission', href: null, tabBarStyle: { display: 'none' } }} />
    </Tabs>
  );
}

export default function DriverAppLayout() {
  // Web uses FontFaceObserver (expo-font) with a timeout; on failure we still mount so the app is usable with system fonts.
  const [fontsLoaded, fontError] = usePlusJakartaFonts({
    PlusJakartaSans_400Regular,
    PlusJakartaSans_500Medium,
    PlusJakartaSans_600SemiBold,
    PlusJakartaSans_700Bold,
    PlusJakartaSans_800ExtraBold,
  });
  const fontsReady = fontsLoaded || fontError != null;

  // ✅ Keep roleVerified from deepak/main
  const { user, profile, loading, refreshSession } = useAuth();
  const queryClient = useQueryClient();
  const linkedDriversSyncedRef = useRef(false);
  const [wrongRoleArmed, setWrongRoleArmed] = useState(false);
  const roleRefreshAttemptedRef = useRef(false);

  useEffect(() => {
    void hydrateDriverSignupSuccessFlag();
  }, []);

  useEffect(() => {
    if (loading || !user || profile?.role !== 'driver') return;
    void consumePendingDriverInviteAfterAuth();
  }, [loading, user, profile?.role]);

  // Payments / parties saved with no signal: send them when the app opens,
  // returns to the foreground, or the network comes back.
  useDriverIndieOutboxFlush(!loading && Boolean(user) && profile?.role === 'driver');

  // Deep links remount auth from JWT metadata. If metadata lags public.profiles
  // (or vice versa), refresh once so DB hydration can resolve driver role before
  // we bounce to the organisation shell.
  useEffect(() => {
    if (loading || !user || !profile) return;
    if (profile.role === 'driver') {
      roleRefreshAttemptedRef.current = false;
      return;
    }
    if (roleRefreshAttemptedRef.current) return;
    roleRefreshAttemptedRef.current = true;
    void refreshSession();
  }, [loading, user, profile, refreshSession]);

  useEffect(() => {
    if (fontError && __DEV__ && Platform.OS === 'web') {
      console.warn(
        '[DriverAppLayout] Plus Jakarta font load failed; using system fallbacks.',
        fontError,
      );
    }
  }, [fontError]);

  // JWT session metadata can lag behind public.profiles.role (QA role flips,
  // admin updates). Auth merges DB profile asynchronously — give it a short
  // grace window before treating a non-driver JWT/session profile as final,
  // otherwise deep links like /capture-payment and /receivable/:id flash the
  // organisation /trips shell then bounce.
  useEffect(() => {
    if (loading || !user || !profile) {
      setWrongRoleArmed(false);
      return;
    }
    if (profile.role === 'driver') {
      setWrongRoleArmed(false);
      return;
    }
    setWrongRoleArmed(false);
    const timer = setTimeout(() => setWrongRoleArmed(true), WRONG_ROLE_HYDRATION_GRACE_MS);
    return () => clearTimeout(timer);
  }, [loading, user, profile]);

  // A resolved non-driver has no business in this group — never gate on it.
  // Gating would render the splash with no exit (this layout has no redirect of
  // its own), which is how a driver -> logout -> login-as-user hung on
  // "Loading..." forever. Send them to their own shell instead.
  const wrongRole =
    wrongRoleArmed &&
    !loading &&
    Boolean(user) &&
    Boolean(profile) &&
    profile?.role !== 'driver';

  // ✅ Gate includes fonts + auth checks — waiting states only, never wrongRole.
  // While grace is running for a non-driver session profile, keep the splash so
  // deep links do not paint the dispatcher shell.
  const profileRole = profile?.role ?? null;
  const awaitingRoleHydration =
    !loading &&
    Boolean(user) &&
    profileRole != null &&
    profileRole !== 'driver' &&
    !wrongRoleArmed;
  const gate =
    !wrongRole &&
    (awaitingRoleHydration ||
      !fontsReady ||
      loading ||
      !user ||
      profileRole == null ||
      profileRole !== 'driver');

  // Phase 0 perf: session origin when driver shell becomes interactive.
  useEffect(() => {
    if (gate) return;
    beginDriverPerfSession();
  }, [gate]);

  // Phase 2: sync linked drivers once per driver session (login / cold restore), not on poll.
  useEffect(() => {
    if (gate) {
      linkedDriversSyncedRef.current = false;
      return;
    }
    if (!profile?.uid || linkedDriversSyncedRef.current) return;
    linkedDriversSyncedRef.current = true;
    void syncAndInvalidateLinkedDrivers(queryClient, profile.uid);
  }, [gate, profile?.uid, queryClient]);

  // Non-driver landed in the driver group (e.g. logged out as driver, back in as
  // a user while on /profile — both groups define that route). Hand off to the
  // business shell rather than showing a splash this layout can never dismiss.
  if (wrongRole) {
    return <Redirect href={DEFAULT_DISPATCHER_ROUTE} />;
  }

  if (gate) {
    return (
      <AppLoadingSplash
        variant={loading ? 'session' : !fontsReady ? 'preparing' : 'generic'}
        style={styles.gate}
      />
    );
  }

  return (
    <DriverThemeProvider>
      <DriverAvatarProvider>
        <DriverCommunicationProvider>
          <DriverIncomingMessageProvider>
            <DriverInviteModalProvider>
              <DriverTripOpsProvider>
                <DriverTabsNavigator />
                <DriverTripCompletedHost />
                <DcoEmploymentConflictModal />
                <DcoApprovalPromptHost />
              </DriverTripOpsProvider>
            </DriverInviteModalProvider>
          </DriverIncomingMessageProvider>
        </DriverCommunicationProvider>
      </DriverAvatarProvider>
    </DriverThemeProvider>
  );
}

const styles = StyleSheet.create({
  gate: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#f8fafc',
  },
});