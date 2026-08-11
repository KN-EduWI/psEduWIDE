const variables: Record<string, unknown> = {};
const variableScopes: Record<string, unknown>[] = [variables];
let readInput: (variableName: string) => string | null = () => null;
let writeOutput: (value: string) => void = () => {};
let traceExecution: ((event: DebugEvent) => void) | undefined;
let currentOutput: string[] = [];
let loopDepth = 0;

type FunctionDefinition = {
  arguments: string[];
  lines: string[];
  bodyStart: number;
  bodyEnd: number;
  bodyIndentation: number;
};

type PseudoArray = {
  kind: "pseudo-array";
  firstIndex: number;
  lastIndex: number;
  values: unknown[];
};

const functions: Record<string, FunctionDefinition> = {};
let functionCallDepth = 0;

class ReturnSignal {
  readonly value: unknown;

  constructor(value: unknown) {
    this.value = value;
  }
}

class BreakSignal {}

class ContinueSignal {}

function createPseudoArray(
  firstIndex: number,
  lastIndex: number,
  initialValues?: unknown[],
): PseudoArray {
  if (!Number.isInteger(firstIndex) || !Number.isInteger(lastIndex)) {
    throw new Error("Granice tablicy muszą być liczbami całkowitymi.");
  }

  if (lastIndex < firstIndex) {
    throw new Error("Końcowy indeks tablicy nie może być mniejszy od początkowego.");
  }

  return {
    kind: "pseudo-array",
    firstIndex,
    lastIndex,
    values:
      initialValues ?? new Array(lastIndex - firstIndex + 1).fill(undefined),
  };
}

function isPseudoArray(value: unknown): value is PseudoArray {
  return (
    typeof value === "object" &&
    value !== null &&
    "kind" in value &&
    value.kind === "pseudo-array"
  );
}

function formatValue(value: unknown): string {
  if (isPseudoArray(value)) {
    return `[${value.values.map(formatValue).join(", ")}]`;
  }

  if (value === true) {
    return "prawda";
  }

  if (value === false) {
    return "fałsz";
  }

  if (value === undefined) {
    return "niezdefiniowano";
  }

  return String(value);
}

function parseInputValue(value: string): unknown {
  const trimmed = value.trim();

  if (/^-?(?:\d+(?:\.\d*)?|\.\d+)$/.test(trimmed)) {
    return Number(trimmed);
  }

  if (trimmed === "prawda") {
    return true;
  }

  if (trimmed === "fałsz" || trimmed === "falsz") {
    return false;
  }

  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    return trimmed.slice(1, -1);
  }

  return value;
}

function arrayOffset(array: PseudoArray, index: number): number {
  if (!Number.isInteger(index)) {
    throw new Error(`Indeks tablicy musi być liczbą całkowitą: ${index}.`);
  }

  if (index < array.firstIndex || index > array.lastIndex) {
    throw new Error(
      `Indeks ${index} jest poza zakresem tablicy [${array.firstIndex}..${array.lastIndex}].`,
    );
  }

  return index - array.firstIndex;
}

type OperatorMatch = {
  index: number;
  operator: string;
};

function isIdentifierCharacter(char: string | undefined): boolean {
  if (char === undefined) {
    return false;
  }

  return /[a-zA-Z0-9_ąćęłńóśźżĄĆĘŁŃÓŚŹŻ]/.test(char);
}

function isWordOperator(operator: string): boolean {
  return /^[a-zA-Z_ąćęłńóśźżĄĆĘŁŃÓŚŹŻ]+$/.test(operator);
}

function hasWordBoundaries(
  expression: string,
  index: number,
  operator: string,
): boolean {
  const before = expression[index - 1];
  const after = expression[index + operator.length];

  return !isIdentifierCharacter(before) && !isIdentifierCharacter(after);
}

function splitTopLevelElements(input: string): string[] {
  const parts: string[] = [];
  let current = "";
  let bracketsDepth = 0;
  let parenthesesDepth = 0;
  let quote: '"' | "'" | null = null;
  let escaped = false;

  for (const char of input) {
    if (quote !== null) {
      current += char;

      if (escaped) {
        escaped = false;
      } else if (char === "\\") {
        escaped = true;
      } else if (char === quote) {
        quote = null;
      }

      continue;
    }

    if (char === '"' || char === "'") {
      quote = char;
    } else if (char === "[") {
      bracketsDepth += 1;
    } else if (char === "]") {
      bracketsDepth -= 1;
    } else if (char === "(") {
      parenthesesDepth += 1;
    } else if (char === ")") {
      parenthesesDepth -= 1;
    }

    if (
      char === "," &&
      bracketsDepth === 0 &&
      parenthesesDepth === 0
    ) {
      parts.push(current.trim());
      current = "";
      continue;
    }

    current += char;
  }

  if (current.trim() !== "") {
    parts.push(current.trim());
  }

  return parts;
}

function shouldStripOuterParentheses(expression: string): boolean {
  expression = expression.trim();

  if (!expression.startsWith("(") || !expression.endsWith(")")) {
    return false;
  }

  let depth = 0;

  for (let i = 0; i < expression.length; i++) {
    const char = expression[i];

    if (char === "(") {
      depth += 1;
    } else if (char === ")") {
      depth -= 1;
    }

    if (depth === 0 && i < expression.length - 1) {
      return false;
    }
  }

  return depth === 0;
}

function isUnaryMinusAt(expression: string, index: number): boolean {
  if (expression[index] !== "-") {
    return false;
  }

  const prefix = expression.slice(0, index).trimEnd();

  if (prefix === "") {
    return true;
  }

  const previousCharacter = prefix[prefix.length - 1];

  if ("([,+-*/<>=.".includes(previousCharacter)) {
    return true;
  }

  const precedingWordOperators = ["div", "mod", "oraz", "lub", "nie"];

  for (const operator of precedingWordOperators) {
    if (!prefix.endsWith(operator)) {
      continue;
    }

    const operatorStart = prefix.length - operator.length;
    const beforeOperator = prefix[operatorStart - 1];

    if (!isIdentifierCharacter(beforeOperator)) {
      return true;
    }
  }

  return false;
}

function findTopLevelOperator(
  expression: string,
  operators: string[],
): OperatorMatch | null {
  let parenthesesDepth = 0;
  let bracketsDepth = 0;

  let quote: '"' | "'" | null = null;
  let escaped = false;

  let lastMatch: OperatorMatch | null = null;

  const sortedOperators = [...operators].sort(
    (first, second) => second.length - first.length,
  );

  for (let i = 0; i < expression.length; i++) {
    const char = expression[i];

    if (quote !== null) {
      if (escaped) {
        escaped = false;
        continue;
      }

      if (char === "\\") {
        escaped = true;
        continue;
      }

      if (char === quote) {
        quote = null;
      }

      continue;
    }

    if (char === '"' || char === "'") {
      quote = char;
      continue;
    }

    if (char === "(") {
      parenthesesDepth += 1;
      continue;
    }

    if (char === ")") {
      parenthesesDepth -= 1;
      continue;
    }

    if (char === "[") {
      bracketsDepth += 1;
      continue;
    }

    if (char === "]") {
      bracketsDepth -= 1;
      continue;
    }

    if (parenthesesDepth !== 0 || bracketsDepth !== 0) {
      continue;
    }

    for (const operator of sortedOperators) {
      if (!expression.startsWith(operator, i)) {
        continue;
      }

      if (
        isWordOperator(operator) &&
        !hasWordBoundaries(expression, i, operator)
      ) {
        continue;
      }

      if (
        operator === "=" &&
        (expression[i - 1] === "<" || expression[i - 1] === ">")
      ) {
        continue;
      }

      if (operator === "-" && isUnaryMinusAt(expression, i)) {
        continue;
      }

      lastMatch = {
        index: i,
        operator,
      };

      i += operator.length - 1;
      break;
    }
  }

  return lastMatch;
}

function getVariable(name: string): unknown {
  for (let index = variableScopes.length - 1; index >= 0; index -= 1) {
    if (name in variableScopes[index]) {
      return variableScopes[index][name];
    }
  }

  throw new Error(`Nieznana zmienna: ${name}`);
}

function setVariable(name: string, value: unknown): void {
  variableScopes[variableScopes.length - 1][name] = value;
}

function emitTrace(
  line: number,
  kind: DebugEvent["kind"],
  description: string,
): void {
  if (traceExecution === undefined) {
    return;
  }

  const visibleVariables: Record<string, string> = {};

  for (const scope of variableScopes) {
    for (const [name, value] of Object.entries(scope)) {
      visibleVariables[name] = formatValue(value);
    }
  }

  traceExecution({
    line,
    kind,
    description,
    variables: visibleVariables,
    functions: Object.keys(functions),
    output: [...currentOutput],
  });
}

function callFunction(name: string, argumentExpressions: string[]): unknown {
  const definition = functions[name];

  if (definition === undefined) {
    throw new Error(`Nieznana funkcja: ${name}`);
  }

  if (argumentExpressions.length !== definition.arguments.length) {
    throw new Error(
      `Funkcja "${name}" oczekuje ${definition.arguments.length} argumentów, otrzymała ${argumentExpressions.length}.`,
    );
  }

  const argumentValues = argumentExpressions.map(parseExpression);
  const localScope: Record<string, unknown> = {};

  for (let index = 0; index < definition.arguments.length; index += 1) {
    localScope[definition.arguments[index]] = argumentValues[index];
  }

  variableScopes.push(localScope);
  functionCallDepth += 1;

  try {
    executeBlock(
      definition.lines,
      definition.bodyStart,
      definition.bodyEnd,
      definition.bodyIndentation,
    );
  } catch (error) {
    if (error instanceof ReturnSignal) {
      return error.value;
    }

    throw error;
  } finally {
    functionCallDepth -= 1;
    variableScopes.pop();
  }

  return undefined;
}

function parseExpression(expression: string): unknown {
  expression = expression.trim();

  if (expression === "") {
    throw new Error("Puste wyrażenie.");
  }

  if (shouldStripOuterParentheses(expression)) {
    return parseExpression(expression.slice(1, -1));
  }

  const logicalOrOperator = findTopLevelOperator(expression, ["lub"]);

  const logicalAndOperator = findTopLevelOperator(expression, ["oraz"]);

  const equalityOperator = findTopLevelOperator(expression, ["=", "<>"]);

  const comparisonOperator = findTopLevelOperator(expression, [
    "<=",
    ">=",
    "<",
    ">",
  ]);

  const additionOperator = findTopLevelOperator(expression, ["+", "-"]);

  const multiplicationOperator = findTopLevelOperator(expression, [
    "*",
    "/",
    "div",
    "mod",
  ]);

  const operatorMatch =
    logicalOrOperator ??
    logicalAndOperator ??
    equalityOperator ??
    comparisonOperator ??
    additionOperator ??
    multiplicationOperator;

  if (operatorMatch !== null) {
    const { index, operator } = operatorMatch;

    const leftExpression = expression.slice(0, index);

    const rightExpression = expression.slice(index + operator.length);

    const leftValue = parseExpression(leftExpression);
    const rightValue = parseExpression(rightExpression);

    switch (operator) {
      case "oraz":
      case "lub": {
        if (typeof leftValue !== "boolean" || typeof rightValue !== "boolean") {
          throw new Error(
            `Operator "${operator}" wymaga dwóch wartości logicznych.`,
          );
        }

        return operator === "oraz"
          ? leftValue && rightValue
          : leftValue || rightValue;
      }

      case "=":
        return leftValue === rightValue;

      case "<>":
        return leftValue !== rightValue;

      case "<":
      case "<=":
      case ">":
      case ">=": {
        if (typeof leftValue !== "number" || typeof rightValue !== "number") {
          throw new Error(`Operator "${operator}" wymaga dwóch liczb.`);
        }

        switch (operator) {
          case "<":
            return leftValue < rightValue;

          case "<=":
            return leftValue <= rightValue;

          case ">":
            return leftValue > rightValue;

          case ">=":
            return leftValue >= rightValue;
        }

        break;
      }

      case "+":
      case "-":
      case "*":
      case "/":
      case "div":
      case "mod": {
        if (
          operator === "+" &&
          typeof leftValue === "string" &&
          typeof rightValue === "string"
        ) {
          return leftValue + rightValue;
        }

        if (typeof leftValue !== "number" || typeof rightValue !== "number") {
          throw new Error(`Operator "${operator}" wymaga dwóch liczb.`);
        }

        if (["/", "div", "mod"].includes(operator) && rightValue === 0) {
          throw new Error("Dzielenie przez zero.");
        }

        switch (operator) {
          case "+":
            return leftValue + rightValue;

          case "-":
            return leftValue - rightValue;

          case "*":
            return leftValue * rightValue;

          case "/":
            return leftValue / rightValue;

          case "div":
            return Math.trunc(leftValue / rightValue);

          case "mod":
            return leftValue % rightValue;
        }

        break;
      }

      default:
        throw new Error(`Nieznany operator: ${operator}`);
    }
  }

  if (expression === "prawda") {
    return true;
  }

  if (expression === "fałsz" || expression === "falsz") {
    return false;
  }

  if (/^nie\b/.test(expression)) {
    const value = parseExpression(expression.slice(3));

    if (typeof value !== "boolean") {
      throw new Error('Operator "nie" wymaga wartości logicznej.');
    }

    return !value;
  }

  const arrayDeclaration = expression.match(
    /^tablica\s*\[\s*(.+?)\s*\.\.\s*(.+?)\s*\]$/i,
  );

  if (arrayDeclaration !== null) {
    const firstIndex = parseExpression(arrayDeclaration[1]);
    const lastIndex = parseExpression(arrayDeclaration[2]);

    if (typeof firstIndex !== "number" || typeof lastIndex !== "number") {
      throw new Error("Granice tablicy muszą być liczbami.");
    }

    return createPseudoArray(firstIndex, lastIndex);
  }

  const arrayAccess = expression.match(
    /^([\p{L}_][\p{L}\p{N}_]*)\s*\[\s*(.+)\s*\]$/u,
  );

  if (arrayAccess !== null) {
    const array = getVariable(arrayAccess[1]);
    const index = parseExpression(arrayAccess[2]);

    if (typeof index !== "number") {
      throw new Error("Indeks musi być liczbą.");
    }

    if (typeof array === "string") {
      if (!Number.isInteger(index) || index < 1 || index > array.length) {
        throw new Error(
          `Indeks ${index} jest poza zakresem napisu [1..${array.length}].`,
        );
      }

      return array[index - 1];
    }

    if (!isPseudoArray(array)) {
      throw new Error(`Zmienna "${arrayAccess[1]}" nie jest tablicą.`);
    }

    return array.values[arrayOffset(array, index)];
  }

  const functionCall = expression.match(
    /^([\p{L}_][\p{L}\p{N}_]*)\s*\((.*)\)$/u,
  );

  if (functionCall !== null) {
    const argumentText = functionCall[2].trim();
    const argumentExpressions =
      argumentText === "" ? [] : splitTopLevelElements(argumentText);

    if (functionCall[1] === "długość" || functionCall[1] === "dlugosc") {
      if (argumentExpressions.length !== 1) {
        throw new Error('Funkcja "długość" oczekuje jednego argumentu.');
      }

      const value = parseExpression(argumentExpressions[0]);

      if (typeof value === "string") {
        return value.length;
      }

      if (isPseudoArray(value)) {
        return value.values.length;
      }

      throw new Error('Funkcja "długość" wymaga napisu albo tablicy.');
    }

    return callFunction(functionCall[1], argumentExpressions);
  }

  if (expression.startsWith("[") && expression.endsWith("]")) {
    const arrayElements = splitTopLevelElements(expression.slice(1, -1));
    const values: unknown[] = [];

    for (const element of arrayElements) {
      values.push(parseExpression(element));
    }

    if (values.length === 0) {
      return {
        kind: "pseudo-array",
        firstIndex: 1,
        lastIndex: 0,
        values: [],
      } satisfies PseudoArray;
    }

    return createPseudoArray(1, values.length, values);
  }

  if (expression.startsWith('"') && expression.endsWith('"')) {
    return expression.slice(1, -1);
  }

  if (expression.startsWith("'") && expression.endsWith("'")) {
    return expression.slice(1, -1);
  }

  if (expression.startsWith("-") && expression.length > 1) {
    const value = parseExpression(expression.slice(1));

    if (typeof value !== "number") {
      throw new Error(`Nie można zastosować minusa do: ${expression}`);
    }

    return -value;
  }

  const numberPattern = /^(?:\d+(?:\.\d*)?|\.\d+)$/;

  if (numberPattern.test(expression)) {
    return Number(expression);
  }

  for (let index = variableScopes.length - 1; index >= 0; index -= 1) {
    if (expression in variableScopes[index]) {
      return getVariable(expression);
    }
  }

  throw new Error(
    `Nieznana zmienna lub nieprawidłowe wyrażenie: ${expression}`,
  );
}

function stringToVariable(str: string): unknown {
  return parseExpression(str);
}

function executeInstruction(line: string) {
  const instruction = line.trim();
  const inputInstruction = instruction.match(
    /^wprowadź\s*\(\s*([\p{L}_][\p{L}\p{N}_]*)\s*\)$/iu,
  );

  if (inputInstruction !== null) {
    const value = readInput(inputInstruction[1]);

    if (value === null) {
      throw new Error(`Anulowano wprowadzanie zmiennej "${inputInstruction[1]}".`);
    }

    setVariable(inputInstruction[1], parseInputValue(value));
    return;
  }

  const outputInstruction = instruction.match(/^wypisz\s*\((.*)\)$/iu);

  if (outputInstruction !== null) {
    const expression = outputInstruction[1].trim();

    if (expression === "") {
      throw new Error('Instrukcja "wypisz" wymaga wartości.');
    }

    writeOutput(formatValue(parseExpression(expression)));
    return;
  }

  const assignment = instruction.match(/^(.+?)\s*<-\s*(.+)$/);

  if (assignment !== null) {
    const target = assignment[1].trim();
    const result = stringToVariable(assignment[2]);

    if (result === undefined) {
      throw new Error(
        `Nie można przypisać wyniku funkcji, która nie zwróciła wartości.`,
      );
    }

    const arrayTarget = target.match(
      /^([\p{L}_][\p{L}\p{N}_]*)\s*\[\s*(.+)\s*\]$/u,
    );

    if (arrayTarget !== null) {
      const array = getVariable(arrayTarget[1]);
      const index = parseExpression(arrayTarget[2]);

      if (!isPseudoArray(array)) {
        throw new Error(`Zmienna "${arrayTarget[1]}" nie jest tablicą.`);
      }

      if (typeof index !== "number") {
        throw new Error("Indeks tablicy musi być liczbą.");
      }

      array.values[arrayOffset(array, index)] = result;
      return;
    }

    if (!/^[\p{L}_][\p{L}\p{N}_]*$/u.test(target)) {
      throw new Error(`Nieprawidłowy cel przypisania: ${target}.`);
    }

    setVariable(target, result);
    return;
  }

  if (/^[\p{L}_][\p{L}\p{N}_]*\s*\(.*\)$/u.test(instruction)) {
    parseExpression(instruction);
  }
}

function indentationOf(line: string): number {
  const whitespace = line.match(/^[ \t]*/)?.[0] ?? "";

  return [...whitespace].reduce(
    (width, character) => width + (character === "\t" ? 2 : 1),
    0,
  );
}

function nextNonEmptyLine(lines: string[], start: number, end: number): number {
  let index = start;

  while (index < end && lines[index].trim() === "") {
    index += 1;
  }

  return index;
}

function conditionalExpression(line: string): string | null {
  const match = line
    .trim()
    .match(/^(?:jeżeli|inaczej\s+jeżeli)\s+(.+)\s+wtedy$/i);

  return match?.[1] ?? null;
}

function executeConditional(
  lines: string[],
  start: number,
  end: number,
  indentation: number,
): number {
  let index = start;
  let branchWasExecuted = false;

  while (index < end) {
    const header = lines[index].trim();
    const expression = conditionalExpression(header);
    const isElse = /^inaczej$/i.test(header);

    if (expression === null && !isElse) {
      break;
    }

    const bodyStart = nextNonEmptyLine(lines, index + 1, end);

    if (bodyStart >= end || indentationOf(lines[bodyStart]) <= indentation) {
      throw new Error(`Brak wciętego bloku instrukcji po linii ${index + 1}.`);
    }

    const bodyIndentation = indentationOf(lines[bodyStart]);
    let bodyEnd = bodyStart;

    while (
      bodyEnd < end &&
      (lines[bodyEnd].trim() === "" ||
        indentationOf(lines[bodyEnd]) > indentation)
    ) {
      bodyEnd += 1;
    }

    if (!branchWasExecuted) {
      let shouldExecute = isElse;

      if (expression !== null) {
        const result = parseExpression(expression);

        if (typeof result !== "boolean") {
          throw new Error(
            `Warunek w linii ${index + 1} nie jest wartością logiczną.`,
          );
        }

        shouldExecute = result;
      }

      emitTrace(
        index + 1,
        "warunek",
        isElse ? "gałąź inaczej" : `${expression} → ${formatValue(shouldExecute)}`,
      );

      if (shouldExecute) {
        executeBlock(lines, bodyStart, bodyEnd, bodyIndentation);
        branchWasExecuted = true;
      }
    }

    index = nextNonEmptyLine(lines, bodyEnd, end);

    if (
      index >= end ||
      indentationOf(lines[index]) !== indentation ||
      !/^inaczej(?:\s+jeżeli\b.*\s+wtedy)?$/i.test(lines[index].trim())
    ) {
      break;
    }

    if (isElse) {
      throw new Error(`Instrukcja po "inaczej" w linii ${index + 1}.`);
    }
  }

  return index;
}

function executeWhile(
  lines: string[],
  start: number,
  end: number,
  indentation: number,
): number {
  const match = lines[start]
    .trim()
    .match(/^dopóki\s+(.+)\s+wykonuj$/i);

  if (match === null) {
    throw new Error(`Nieprawidłowa pętla "dopóki" w linii ${start + 1}.`);
  }

  const expression = match[1];
  const bodyStart = nextNonEmptyLine(lines, start + 1, end);

  if (
    bodyStart >= end ||
    indentationOf(lines[bodyStart]) <= indentation
  ) {
    throw new Error(
      `Brak wciętego bloku instrukcji po linii ${start + 1}.`,
    );
  }

  const bodyIndentation = indentationOf(lines[bodyStart]);
  let bodyEnd = bodyStart;

  while (
    bodyEnd < end &&
    (lines[bodyEnd].trim() === "" ||
      indentationOf(lines[bodyEnd]) > indentation)
  ) {
    bodyEnd += 1;
  }

  loopDepth += 1;

  try {
    while (true) {
      const result = parseExpression(expression);

      if (typeof result !== "boolean") {
        throw new Error(
          `Warunek pętli w linii ${start + 1} nie jest wartością logiczną.`,
        );
      }

      emitTrace(
        start + 1,
        "pętla",
        `${expression} → ${formatValue(result)}`,
      );

      if (!result) {
        break;
      }

      try {
        executeBlock(lines, bodyStart, bodyEnd, bodyIndentation);
      } catch (error) {
        if (error instanceof BreakSignal) {
          break;
        }

        if (error instanceof ContinueSignal) {
          continue;
        }

        throw error;
      }
    }
  } finally {
    loopDepth -= 1;
  }

  return nextNonEmptyLine(lines, bodyEnd, end);
}

function numericExpression(expression: string, description: string): number {
  const value = parseExpression(expression);

  if (typeof value !== "number" || !Number.isFinite(value)) {
    throw new Error(`${description} musi być skończoną liczbą.`);
  }

  return value;
}

function executeFor(
  lines: string[],
  start: number,
  end: number,
  indentation: number,
): number {
  const header = lines[start].trim();
  const traditionalMatch = header.match(
    /^dla\s+([\p{L}_][\p{L}\p{N}_]*)\s+od\s+(.+?)\s+do\s+(.+?)(?:\s+krok\s+(.+?))?\s+wykonuj$/iu,
  );
  const rangeMatch = header.match(
    /^dla\s+([\p{L}_][\p{L}\p{N}_]*)\s+<-\s+(.+?)\s*\.\.\s*(.+?)\s+wykonuj$/iu,
  );

  if (traditionalMatch === null && rangeMatch === null) {
    throw new Error(`Nieprawidłowa pętla "dla" w linii ${start + 1}.`);
  }

  let variableName: string;
  let firstValue: number;
  let lastValue: number;
  let step: number;

  if (traditionalMatch !== null) {
    variableName = traditionalMatch[1];
    firstValue = numericExpression(
      traditionalMatch[2],
      `Początek pętli w linii ${start + 1}`,
    );
    lastValue = numericExpression(
      traditionalMatch[3],
      `Koniec pętli w linii ${start + 1}`,
    );
    step =
      traditionalMatch[4] === undefined
        ? firstValue <= lastValue
          ? 1
          : -1
        : numericExpression(
            traditionalMatch[4],
            `Krok pętli w linii ${start + 1}`,
          );
  } else {
    variableName = rangeMatch![1];
    const sequenceElements = splitTopLevelElements(rangeMatch![2]);

    if (sequenceElements.length < 1 || sequenceElements.length > 2) {
      throw new Error(
        `Zakres pętli w linii ${start + 1} wymaga jednej lub dwóch wartości początkowych.`,
      );
    }

    firstValue = numericExpression(
      sequenceElements[0],
      `Początek pętli w linii ${start + 1}`,
    );
    lastValue = numericExpression(
      rangeMatch![3],
      `Koniec pętli w linii ${start + 1}`,
    );

    if (sequenceElements.length === 2) {
      const secondValue = numericExpression(
        sequenceElements[1],
        `Drugi element ciągu w linii ${start + 1}`,
      );
      step = secondValue - firstValue;
    } else {
      step = firstValue <= lastValue ? 1 : -1;
    }
  }

  if (step === 0) {
    throw new Error(`Krok pętli w linii ${start + 1} nie może wynosić zero.`);
  }

  const bodyStart = nextNonEmptyLine(lines, start + 1, end);

  if (
    bodyStart >= end ||
    indentationOf(lines[bodyStart]) <= indentation
  ) {
    throw new Error(
      `Brak wciętego bloku instrukcji po linii ${start + 1}.`,
    );
  }

  const bodyIndentation = indentationOf(lines[bodyStart]);
  let bodyEnd = bodyStart;

  while (
    bodyEnd < end &&
    (lines[bodyEnd].trim() === "" ||
      indentationOf(lines[bodyEnd]) > indentation)
  ) {
    bodyEnd += 1;
  }

  const isInRange =
    step > 0
      ? (value: number) => value <= lastValue
      : (value: number) => value >= lastValue;

  loopDepth += 1;

  try {
    for (let value = firstValue; isInRange(value); value += step) {
      setVariable(variableName, value);
      emitTrace(
        start + 1,
        "pętla",
        `${variableName} = ${formatValue(value)}`,
      );

      try {
        executeBlock(lines, bodyStart, bodyEnd, bodyIndentation);
      } catch (error) {
        if (error instanceof BreakSignal) {
          break;
        }

        if (error instanceof ContinueSignal) {
          continue;
        }

        throw error;
      }
    }
  } finally {
    loopDepth -= 1;
  }

  return nextNonEmptyLine(lines, bodyEnd, end);
}

function registerFunction(
  lines: string[],
  start: number,
  end: number,
  indentation: number,
): number {
  const match = lines[start]
    .trim()
    .match(/^funkcja\s+([\p{L}_][\p{L}\p{N}_]*)\s*\((.*)\)\s*:$/iu);

  if (match === null) {
    throw new Error(`Nieprawidłowa definicja funkcji w linii ${start + 1}.`);
  }

  const argumentText = match[2].trim();
  const argumentNames =
    argumentText === "" ? [] : splitTopLevelElements(argumentText);
  const uniqueArguments = new Set<string>();

  for (const argumentName of argumentNames) {
    if (!/^[\p{L}_][\p{L}\p{N}_]*$/u.test(argumentName)) {
      throw new Error(
        `Nieprawidłowy argument "${argumentName}" w linii ${start + 1}.`,
      );
    }

    if (uniqueArguments.has(argumentName)) {
      throw new Error(
        `Argument "${argumentName}" występuje więcej niż raz w linii ${start + 1}.`,
      );
    }

    uniqueArguments.add(argumentName);
  }

  const bodyStart = nextNonEmptyLine(lines, start + 1, end);

  if (
    bodyStart >= end ||
    indentationOf(lines[bodyStart]) <= indentation
  ) {
    throw new Error(
      `Brak wciętego ciała funkcji po linii ${start + 1}.`,
    );
  }

  const bodyIndentation = indentationOf(lines[bodyStart]);
  let bodyEnd = bodyStart;

  while (
    bodyEnd < end &&
    (lines[bodyEnd].trim() === "" ||
      indentationOf(lines[bodyEnd]) > indentation)
  ) {
    bodyEnd += 1;
  }

  functions[match[1]] = {
    arguments: argumentNames,
    lines,
    bodyStart,
    bodyEnd,
    bodyIndentation,
  };

  emitTrace(
    start + 1,
    "funkcja",
    `${match[1]}(${argumentNames.join(", ")})`,
  );

  return nextNonEmptyLine(lines, bodyEnd, end);
}

function executeBlock(
  lines: string[],
  start: number,
  end: number,
  indentation: number,
): void {
  let index = start;

  while (index < end) {
    if (lines[index].trim() === "") {
      index += 1;
      continue;
    }

    const currentIndentation = indentationOf(lines[index]);

    if (currentIndentation !== indentation) {
      throw new Error(`Nieprawidłowe wcięcie w linii ${index + 1}.`);
    }

    if (/^jeżeli\b/i.test(lines[index].trim())) {
      index = executeConditional(lines, index, end, indentation);
      continue;
    }

    if (/^inaczej\b/i.test(lines[index].trim())) {
      throw new Error(
        `"inaczej" bez pasującego "jeżeli" w linii ${index + 1}.`,
      );
    }

    if (/^dopóki\b/i.test(lines[index].trim())) {
      index = executeWhile(lines, index, end, indentation);
      continue;
    }

    if (/^dla\b/i.test(lines[index].trim())) {
      index = executeFor(lines, index, end, indentation);
      continue;
    }

    if (/^funkcja\b/i.test(lines[index].trim())) {
      index = registerFunction(lines, index, end, indentation);
      continue;
    }

    if (/^zwróć(?:\s|$)/i.test(lines[index].trim())) {
      if (functionCallDepth === 0) {
        throw new Error(`"zwróć" poza funkcją w linii ${index + 1}.`);
      }

      const returnExpression = lines[index]
        .trim()
        .replace(/^zwróć(?:\s+|$)/i, "")
        .trim();
      const returnValue =
        returnExpression === "" ? undefined : parseExpression(returnExpression);

      emitTrace(index + 1, "zwróć", formatValue(returnValue));
      throw new ReturnSignal(returnValue);
    }

    if (/^przerwij$/i.test(lines[index].trim())) {
      if (loopDepth === 0) {
        throw new Error(`"przerwij" poza pętlą w linii ${index + 1}.`);
      }

      emitTrace(index + 1, "sterowanie", "przerwij");
      throw new BreakSignal();
    }

    if (/^kontynuuj$/i.test(lines[index].trim())) {
      if (loopDepth === 0) {
        throw new Error(`"kontynuuj" poza pętlą w linii ${index + 1}.`);
      }

      emitTrace(index + 1, "sterowanie", "kontynuuj");
      throw new ContinueSignal();
    }

    emitTrace(index + 1, "instrukcja", lines[index].trim());
    executeInstruction(lines[index]);
    index += 1;
  }
}

export type DebugEvent = {
  line: number;
  kind:
    | "instrukcja"
    | "warunek"
    | "pętla"
    | "funkcja"
    | "zwróć"
    | "sterowanie";
  description: string;
  variables: Record<string, string>;
  functions: string[];
  output: string[];
};

export type InterpreterOptions = {
  input?: (variableName: string) => string | null;
  output?: (value: string) => void;
  trace?: (event: DebugEvent) => void;
};

export function runProgram(
  source: string,
  options: InterpreterOptions = {},
): Record<string, unknown> {
  for (const name of Object.keys(variables)) {
    delete variables[name];
  }

  for (const name of Object.keys(functions)) {
    delete functions[name];
  }

  variableScopes.length = 1;
  functionCallDepth = 0;
  loopDepth = 0;
  readInput = options.input ?? (() => null);
  currentOutput = [];
  writeOutput = (value) => {
    currentOutput.push(value);
    options.output?.(value);
  };
  traceExecution = options.trace;

  const lines = source.replace(/\r\n?/g, "\n").split("\n");
  executeBlock(lines, 0, lines.length, 0);

  traceExecution = undefined;

  return { ...variables };
}
