export type FieldType =
  | "text"
  | "multiline"
  | "checkbox"
  | "radio"
  | "dropdown"
  | "date"
  | "number"
  | "signature";

export type FontName = "Helvetica" | "TimesRoman" | "Courier";

export interface Field {
  id: string;
  type: FieldType;
  /** zero based page index */
  page: number;
  /** position + size in PDF points, origin = top-left of the *displayed* page */
  x: number;
  y: number;
  w: number;
  h: number;
  name: string;
  tooltip: string;
  required: boolean;
  readOnly: boolean;
  /** default text / selected dropdown option / ISO date (date fields) */
  defaultValue: string;
  /** default state for checkbox / radio */
  checked: boolean;
  /** radio option value */
  exportValue: string;
  options: string[];
  fontSize: number; // 0 = auto
  font: FontName;
  color: string;
  bg: string; // "" = transparent
  borderColor: string; // "" = none
  borderWidth: number;
  align: 0 | 1 | 2;
  maxLength: number; // 0 = unlimited
  dateFormat: string;
}

export interface PageInfo {
  /** displayed width / height in points (rotation applied) */
  w: number;
  h: number;
  rotation: number;
  /** PDF view box [x0,y0,x1,y1] in user space */
  view: [number, number, number, number];
}

export interface Project {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  pdf: Uint8Array;
  pages: PageInfo[];
  fields: Field[];
}

export interface ProjectMeta {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  pageCount: number;
  fieldCount: number;
  size: number;
  thumb?: string;
}

export type FieldValue = string | boolean;
export type Values = Record<string, FieldValue>;
