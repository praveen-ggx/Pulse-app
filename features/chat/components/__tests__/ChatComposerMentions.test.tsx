/**
 * End-to-end composer behaviour for @mentions: typing opens ranked
 * suggestions, picking one inserts the handle, and send reports mention ids.
 */
import { fireEvent, render, screen } from "@testing-library/react-native";
import { useState } from "react";
import { ChatSlackDesktopComposer } from "../desktop/ChatSlackDesktopComposer";
import type { ChatMentionCandidate } from "@/features/chat/utils/chatMentions.util";

jest.mock("react-native", () => jest.requireActual("react-native"));
jest.mock("lucide-react-native", () =>
  new Proxy({}, { get: () => () => null }),
);
jest.mock("@/features/chat/components/ChatPartyAvatar", () => ({
  ChatPartyAvatar: () => null,
}));
jest.mock("@/features/chat/components/shared/ChatAnimatedEmoji", () => ({
  ChatAnimatedEmoji: () => null,
}));

const candidates: ChatMentionCandidate[] = [
  { id: "u-ismail", trigger: "@", label: "Ismail Khan", subtitle: "Dispatcher", inThread: true },
  { id: "u-ravi", trigger: "@", label: "Ravi Kumar", subtitle: "Admin" },
  { id: "trip-1", trigger: "#", label: "TRP037", subtitle: "Pune → Mumbai" },
];

function Harness({ onSend }: { onSend: jest.Mock }) {
  const [value, setValue] = useState("");
  return (
    <ChatSlackDesktopComposer
      value={value}
      onChangeText={setValue}
      onSend={onSend}
      placeholder="Message"
      mentionCandidates={candidates}
    />
  );
}

describe("ChatSlackDesktopComposer mentions", () => {
  it("suggests, inserts and reports an @mention", () => {
    const onSend = jest.fn();
    render(<Harness onSend={onSend} />);
    const input = screen.getByPlaceholderText("Message");

    fireEvent.changeText(input, "hey @isma");
    expect(screen.getByText("Mention someone")).toBeTruthy();
    expect(screen.getByLabelText("@Ismail Khan")).toBeTruthy();
    expect(screen.queryByLabelText("@Ravi Kumar")).toBeNull();

    fireEvent.press(screen.getByLabelText("@Ismail Khan"));
    expect(screen.getByDisplayValue("hey @Ismail ")).toBeTruthy();
    expect(screen.queryByText("Mention someone")).toBeNull();

    fireEvent.changeText(input, "hey @Ismail please check");
    fireEvent.press(screen.getByLabelText("Send message"));
    expect(onSend).toHaveBeenCalledWith("hey @Ismail please check", {
      mentionUserIds: ["u-ismail"],
    });
  });

  it("offers trips on #", () => {
    render(<Harness onSend={jest.fn()} />);
    fireEvent.changeText(screen.getByPlaceholderText("Message"), "see #trp");
    expect(screen.getByText("Tag a trip")).toBeTruthy();
    fireEvent.press(screen.getByLabelText("#TRP037"));
    expect(screen.getByDisplayValue("see #TRP037 ")).toBeTruthy();
  });

  it("stays closed without candidates", () => {
    function Plain() {
      const [value, setValue] = useState("");
      return (
        <ChatSlackDesktopComposer value={value} onChangeText={setValue} onSend={jest.fn()} />
      );
    }
    render(<Plain />);
    fireEvent.changeText(screen.getByPlaceholderText("Message"), "@isma");
    expect(screen.queryByText("Mention someone")).toBeNull();
  });
});
