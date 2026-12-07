import {
  Type,
  TextCursorInput,
  SquareCheck,
  CircleDot,
  ChevronDownSquare,
  CalendarDays,
  Hash,
  PenLine,
} from "lucide-react";
import type { FieldType } from "../types";

export const FIELD_ICONS: Record<FieldType, typeof Type> = {
  text: Type,
  multiline: TextCursorInput,
  checkbox: SquareCheck,
  radio: CircleDot,
  dropdown: ChevronDownSquare,
  date: CalendarDays,
  number: Hash,
  signature: PenLine,
};
