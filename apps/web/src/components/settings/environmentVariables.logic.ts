import type { ProviderInstanceEnvironmentVariable } from "@t3tools/contracts";

export type EnvironmentDraftRow = {
  readonly id: string;
  readonly name: string;
  readonly value: ProviderInstanceEnvironmentVariable["value"];
  readonly sensitive: boolean;
  readonly valueRedacted?: boolean;
};

interface ImportedEnvironmentVariable {
  readonly name: string;
  readonly value: string;
}

const ENVIRONMENT_VARIABLE_NAME_MAX_CHARS = 128;
// Pasted text may be .env lines, `export` lines, or a shell alias whose quoted body
// holds several assignments, so match assignments anywhere a shell word can start.
const ASSIGNMENT_PATTERN = /(^|[\s"'`;|&(){}[\],]|\$[Ee]nv:) *([A-Z_][A-Z0-9_]*) *=[ \t]*/g;

function isEnvironmentVariableName(name: string): boolean {
  return (
    name.length >= 2 && name.length <= ENVIRONMENT_VARIABLE_NAME_MAX_CHARS && /[A-Z]/.test(name)
  );
}

function stripLineComment(line: string): string {
  let quote: '"' | "'" | null = null;
  for (let index = 0; index < line.length; index++) {
    const character = line[index];
    if (quote !== null) {
      if (character === "\\" && quote === '"') {
        index++;
        continue;
      }
      if (character === quote) quote = null;
      continue;
    }
    if (character === '"' || character === "'") {
      quote = character;
      continue;
    }
    if (character === "#" && (index === 0 || /\s/.test(line[index - 1] ?? ""))) {
      return line.slice(0, index);
    }
  }
  return line;
}

function joinContinuationLines(text: string): string {
  const lines = text.replace(/\r\n?/g, "\n").split("\n").map(stripLineComment);
  let joined = "";
  for (const line of lines) {
    if (/\\[ \t]*$/.test(line)) {
      // Shell removes the backslash and the newline, keeping the space before it.
      joined += line.replace(/\\[ \t]*$/, "");
    } else {
      joined += `${line}\n`;
    }
  }
  return joined;
}

function parseQuotedValue(line: string, start: number) {
  const quote = line[start]!;
  let value = "";
  let index = start + 1;
  for (; index < line.length; index++) {
    const character = line[index]!;
    if (quote === '"' && character === "\\") {
      const escaped = line[index + 1];
      if (escaped === undefined) break;
      value += escaped === "n" ? "\n" : escaped === "t" ? "\t" : escaped === "r" ? "\r" : escaped;
      index++;
      continue;
    }
    if (character === quote) {
      index++;
      break;
    }
    value += character;
  }
  return { value, end: index };
}

function parseUnquotedValue(line: string, start: number) {
  let index = start;
  while (index < line.length && !/[\s;#]/.test(line[index]!)) index++;
  return { value: line.slice(start, index).replace(/["']+$/, ""), end: index };
}

/** Reads `NAME=value` assignments out of pasted text; later duplicates win. */
export function parseEnvironmentVariables(
  text: string,
): ReadonlyArray<ImportedEnvironmentVariable> {
  const variables = new Map<string, string>();
  for (const line of joinContinuationLines(text).split("\n")) {
    if (!line.includes("=")) continue;
    ASSIGNMENT_PATTERN.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = ASSIGNMENT_PATTERN.exec(line)) !== null) {
      const name = match[2]!;
      // Not a variable: keep scanning inside the text after the `=` so `alias x="FOO=1"` still works.
      if (!isEnvironmentVariableName(name)) continue;
      const { value, end } = /^["']/.test(line.slice(ASSIGNMENT_PATTERN.lastIndex))
        ? parseQuotedValue(line, ASSIGNMENT_PATTERN.lastIndex)
        : parseUnquotedValue(line, ASSIGNMENT_PATTERN.lastIndex);
      ASSIGNMENT_PATTERN.lastIndex = end;
      variables.set(name, value);
    }
  }
  return [...variables].map(([name, value]) => ({ name, value }));
}

function isBlankEnvironmentDraftRow(row: EnvironmentDraftRow): boolean {
  return (
    row.name.trim().length === 0 &&
    row.value === "" &&
    row.sensitive === true &&
    row.valueRedacted === undefined
  );
}

/**
 * Replaces matching rows in place, keeps the imported order for new ones, and drops
 * empty placeholder rows the user opened before pasting.
 */
export function mergeImportedEnvironmentVariables(input: {
  readonly rows: ReadonlyArray<EnvironmentDraftRow>;
  readonly imported: ReadonlyArray<ImportedEnvironmentVariable>;
  readonly managedNames?: ReadonlySet<string> | undefined;
  readonly nextId: () => string;
}): ReadonlyArray<EnvironmentDraftRow> {
  const pending = new Map<string, string>();
  for (const variable of input.imported) {
    if (input.managedNames?.has(variable.name) !== true) {
      pending.set(variable.name, variable.value);
    }
  }
  if (pending.size === 0) return input.rows;

  const next: EnvironmentDraftRow[] = [];
  for (const row of input.rows) {
    if (isBlankEnvironmentDraftRow(row)) continue;
    const name = row.name.trim();
    const value = pending.get(name);
    if (value === undefined) {
      next.push(row);
      continue;
    }
    pending.delete(name);
    // A pasted value is a replacement, so the row is editable again even if it was redacted.
    const { valueRedacted: _valueRedacted, ...rest } = row;
    next.push({ ...rest, value });
  }
  for (const [name, value] of pending) {
    next.push({ id: input.nextId(), name, value, sensitive: true });
  }
  return next;
}
