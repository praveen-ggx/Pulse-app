/**
 * Payment-type marks — same monoline slate language as payment mode logos.
 */
import { memo, type ReactNode } from "react";
import Svg, { Circle, G, Path, Rect } from "react-native-svg";

import Theme from "@/constants/Theme";

const LINE = Theme.textRouteCard;

function Mark({
  size,
  color,
  children,
}: {
  size: number;
  color: string;
  children: ReactNode;
}) {
  return (
    <Svg width={size} height={size} viewBox="0 0 48 48">
      <G
        fill="none"
        stroke={color}
        strokeWidth={1.85}
        strokeLinecap="round"
        strokeLinejoin="round"
      >
        {children}
      </G>
    </Svg>
  );
}

function glyph(kind: string, color: string): ReactNode {
  switch (kind) {
    case "Trip Payment":
      return (
        <>
          <Path d="M8 30 H30 L34 22 H40" />
          <Path d="M12 30 V24 H28 L31 22" />
          <Circle cx={16} cy={33.5} r={2.4} />
          <Circle cx={28} cy={33.5} r={2.4} />
          <Path d="M8 24 H12" />
        </>
      );
    case "Advance Payment":
    case "Advance from Client":
    case "Advance":
    case "advance":
      return (
        <>
          <Circle cx={24} cy={24} r={14} />
          <Path d="M24 31 V17" />
          <Path d="M18.5 22.5 L24 17 L29.5 22.5" />
        </>
      );
    case "Partial Payment":
      return (
        <>
          <Circle cx={24} cy={24} r={14} />
          <Path d="M24 10 V38" />
          <Path d="M24 24 H38" />
        </>
      );
    case "Balance Payment":
    case "settlement":
      return (
        <>
          <Circle cx={24} cy={24} r={14} />
          <Path d="M16.5 24.5 L21.5 29.5 L32 18.5" />
        </>
      );
    case "Extra Charges":
      return (
        <>
          <Circle cx={24} cy={24} r={14} />
          <Path d="M24 17 V31" />
          <Path d="M17 24 H31" />
        </>
      );
    case "Detention Charges":
      return (
        <>
          <Circle cx={24} cy={24} r={14} />
          <Path d="M24 16 V25 L30 28" />
        </>
      );
    case "Cancellation Charges":
      return (
        <>
          <Circle cx={24} cy={24} r={14} />
          <Path d="M16 16 L32 32" />
        </>
      );
    case "Commission":
    case "DRIVER COMMISSION":
      return (
        <>
          <Circle cx={24} cy={24} r={14} />
          <Path d="M18 30 L30 18" />
          <Circle cx={19.5} cy={19.5} r={1.6} fill={color} stroke="none" />
          <Circle cx={28.5} cy={28.5} r={1.6} fill={color} stroke="none" />
        </>
      );
    case "Penalty":
      return (
        <>
          <Path d="M24 10 L40 36 H8 Z" />
          <Path d="M24 20 V27" />
          <Circle cx={24} cy={31.5} r={1.2} fill={color} stroke="none" />
        </>
      );
    case "Adjustment":
    case "adjustment":
      return (
        <>
          <Path d="M10 18 H30" />
          <Circle cx={34} cy={18} r={3.2} />
          <Path d="M18 30 H38" />
          <Circle cx={14} cy={30} r={3.2} />
        </>
      );
    case "salary":
      return (
        <>
          <Circle cx={24} cy={16} r={6} />
          <Path d="M12 36 C13 28 18 25 24 25 C30 25 35 28 36 36" />
        </>
      );
    case "reimbursement":
      return (
        <>
          <Path d="M16 18 H32 C35 18 37 20 37 23 C37 26 35 28 32 28 H18" />
          <Path d="M22 23 L16 28 L22 33" />
        </>
      );
    case "bonus":
      return (
        <>
          <Path d="M24 10 L27.2 18.2 L36 19.2 L29.5 25 L31.4 34 L24 29.4 L16.6 34 L18.5 25 L12 19.2 L20.8 18.2 Z" />
        </>
      );
    case "deduction":
      return (
        <>
          <Circle cx={24} cy={24} r={14} />
          <Path d="M17 24 H31" />
        </>
      );
    case "SUPPLIER PAYMENT":
    case "DRIVER SALARY":
    case "SUPPLIER COST":
      return (
        <>
          <Rect x={8} y={14} width={32} height={22} rx={3} />
          <Path d="M8 20 H40" />
          <Path d="M14 27 H22" />
        </>
      );
    case "Fuel":
      return (
        <>
          <Path d="M18 12 H28 V36 H18 Z" />
          <Path d="M28 18 H33 V26 H28" />
          <Path d="M21 20 H25" />
        </>
      );
    case "Toll":
      return (
        <>
          <Path d="M14 36 V16" />
          <Path d="M14 16 H32" />
          <Path d="M32 16 V24" />
          <Path d="M10 36 H38" />
        </>
      );
    case "Maintenance":
    case "Repair":
      return (
        <>
          <Path d="M18 30 L30 18" />
          <Circle cx={32} cy={16} r={4} />
          <Path d="M16 32 L12 36" />
        </>
      );
    case "Tyre":
      return (
        <>
          <Circle cx={24} cy={24} r={14} />
          <Circle cx={24} cy={24} r={5} />
        </>
      );
    case "Insurance":
      return <Path d="M24 10 L38 16 V24 C38 32 24 38 24 38 C24 38 10 32 10 24 V16 Z" />;
    case "Permit / Tax":
      return (
        <>
          <Path d="M16 10 H28 L34 16 V38 H16 Z" />
          <Path d="M28 10 V16 H34" />
          <Path d="M20 24 H30 M20 30 H28" />
        </>
      );
    case "Parking":
      return (
        <>
          <Circle cx={24} cy={24} r={14} />
          <Path d="M20 31 V17 H26 C29 17 31 19 31 21.5 C31 24 29 26 26 26 H20" />
        </>
      );
    case "Cleaning":
      return (
        <>
          <Path d="M18 32 L30 16" />
          <Path d="M22 12 L26 16 L22 18 Z" />
          <Path d="M16 34 H28" />
        </>
      );
    default:
      return (
        <>
          <Circle cx={16} cy={24} r={2.2} fill={color} stroke="none" />
          <Circle cx={24} cy={24} r={2.2} fill={color} stroke="none" />
          <Circle cx={32} cy={24} r={2.2} fill={color} stroke="none" />
        </>
      );
  }
}

export const PaymentTypeLineIcon = memo(function PaymentTypeLineIcon({
  kind,
  size = 22,
  color = LINE,
}: {
  kind: string;
  size?: number;
  color?: string;
}) {
  return (
    <Mark size={size} color={color}>
      {glyph(kind, color)}
    </Mark>
  );
});
