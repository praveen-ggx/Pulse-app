import { render, screen, waitFor } from "@testing-library/react-native";
import { Text } from "react-native";

jest.mock("react-native", () => jest.requireActual("react-native"));

const mockGetDriverOwnedTrip = jest.fn();
const mockGetAccessibleTripById = jest.fn();

jest.mock("@/features/driver/services/driverOwnedTrip.service", () => ({
  getDriverOwnedTrip: (...a: unknown[]) => mockGetDriverOwnedTrip(...a),
}));
jest.mock("@/features/trips/services/trips.service", () => ({
  getAccessibleTripById: (...a: unknown[]) => mockGetAccessibleTripById(...a),
}));
jest.mock("@/features/drivers/services/driverCapturePayment.service", () => ({
  receivedByTripFromDriverBooks: jest.fn(async () => ({})),
}));
jest.mock("@/features/drivers/services/driverTripExpenses.service", () => ({
  listDriverTripExpensesByTripIds: jest.fn(async () => ({ entries: [] })),
}));
jest.mock("@/features/drivers/utils/selfManagedTripReceipt.util", () => ({
  isSelfManagedTripDetail: (t: { notes?: string } | null) => !!t && t.notes === "SELF",
  selfManagedTripPnlFromTrip: () => ({ due: 0, received: 0, sales: 100, expenses: 0, margin: 100 }),
}));
jest.mock("@/features/drivers/utils/driverPartyReceivables.util", () => ({
  tripReceivablePartyName: () => "Party",
}));
jest.mock("@/features/driver/utils/driverTripSequence.util", () => ({
  getDriverTripDisplayNumber: () => "T1",
}));
jest.mock("@/features/driver/tripSettlement/driverTripSettlement.util", () => ({
  buildDriverLedgerReceiptDetails: () => [],
}));
jest.mock("@/features/drivers/components/DriverLedgerReceiptPreviewModal", () => {
  const { Text: T } = jest.requireActual("react-native");
  return {
    DriverLedgerReceiptPreviewModal: ({ visible }: { visible: boolean }) =>
      visible ? <T testID="receipt">receipt</T> : null,
  };
});
jest.mock("@/components/CenteredLoadingView", () => {
  const { Text: T } = jest.requireActual("react-native");
  return { CenteredLoadingView: () => <T testID="gate-loading">loading</T> };
});
jest.mock("expo-router", () => ({ useRouter: () => ({ push: jest.fn() }) }));
jest.mock("@react-navigation/native", () => ({
  useFocusEffect: (cb: () => void | (() => void)) => {
    const { useEffect: mockUseEffect } = jest.requireActual("react");
    mockUseEffect(() => cb(), [cb]);
  },
}));

import { SelfManagedTripReceiptGate } from "@/features/drivers/components/SelfManagedTripReceiptGate";

const child = <Text testID="trip-detail">trip</Text>;

beforeEach(() => {
  jest.clearAllMocks();
});

describe("SelfManagedTripReceiptGate scope", () => {
  it("org scope renders the trip at once while the check runs", () => {
    mockGetDriverOwnedTrip.mockReturnValue(new Promise(() => {}));
    render(
      <SelfManagedTripReceiptGate tripId="t1" onClose={jest.fn()} scope="org">
        {child}
      </SelfManagedTripReceiptGate>,
    );
    expect(screen.getByTestId("trip-detail")).toBeTruthy();
    expect(screen.queryByTestId("gate-loading")).toBeNull();
  });

  it("org scope never shows the receipt to an office user who only can see the trip", async () => {
    mockGetDriverOwnedTrip.mockResolvedValue({ error: null, trip: null });
    mockGetAccessibleTripById.mockResolvedValue({ trip: { id: "t1", notes: "SELF" } });
    render(
      <SelfManagedTripReceiptGate tripId="t1" onClose={jest.fn()} scope="org">
        {child}
      </SelfManagedTripReceiptGate>,
    );
    await waitFor(() => expect(mockGetDriverOwnedTrip).toHaveBeenCalled());
    expect(mockGetAccessibleTripById).not.toHaveBeenCalled();
    expect(screen.getByTestId("trip-detail")).toBeTruthy();
    expect(screen.queryByTestId("receipt")).toBeNull();
  });

  it("org scope shows the receipt when the viewer drives/owns the Self-Managed trip", async () => {
    mockGetDriverOwnedTrip.mockResolvedValue({ error: null, trip: { id: "t1", notes: "SELF" } });
    render(
      <SelfManagedTripReceiptGate tripId="t1" onClose={jest.fn()} scope="org">
        {child}
      </SelfManagedTripReceiptGate>,
    );
    await waitFor(() => expect(screen.getByTestId("receipt")).toBeTruthy());
    expect(screen.queryByTestId("trip-detail")).toBeNull();
  });

  it("driver scope keeps the accessible-trip fallback", async () => {
    mockGetDriverOwnedTrip.mockResolvedValue({ error: null, trip: null });
    mockGetAccessibleTripById.mockResolvedValue({ trip: { id: "t1", notes: "SELF" } });
    render(
      <SelfManagedTripReceiptGate tripId="t1" onClose={jest.fn()}>
        {child}
      </SelfManagedTripReceiptGate>,
    );
    await waitFor(() => expect(screen.getByTestId("receipt")).toBeTruthy());
    expect(mockGetAccessibleTripById).toHaveBeenCalledWith("t1");
  });

  it("a failed check falls through to the trip instead of a stuck spinner", async () => {
    jest.spyOn(console, "warn").mockImplementation(() => {});
    mockGetDriverOwnedTrip.mockRejectedValue(new Error("network"));
    render(
      <SelfManagedTripReceiptGate tripId="t1" onClose={jest.fn()}>
        {child}
      </SelfManagedTripReceiptGate>,
    );
    await waitFor(() => expect(screen.getByTestId("trip-detail")).toBeTruthy());
  });
});
