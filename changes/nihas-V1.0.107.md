# nihas-V1.0.107

- Round started from V1 d628e9fb7.

## Workspace party pages: driver and vehicle tabs match customer / supplier on mobile (Vasanth, 6 Dec)
- Seen on gogopulse.com at phone width (Workspace → Operations → party → open a row): customer and supplier pages use the slim underlined tab bar; the driver page's tabs rendered as half-screen boxes (a horizontal ScrollView stacked over the content ScrollView split the height on web); the vehicle page used different "Explore" pill chips.
- New shared `PartyProfilePhoneTabBar` (same styles as the customer / supplier card) used by the driver and vehicle hubs on phones. Phone labels match too: "Finance", "Docs". Desktop rails unchanged.
- Checked locally against preprod at phone width: driver (Overview · Compliance · Finance) and vehicle (Overview · Docs · Performance · Drivers) now match.
