import { useEffect, useMemo, useRef, useState } from "react";
import {
  BookOpen,
  Bug,
  ChevronLeft,
  ChevronRight,
  ChevronsRight,
  Code2,
  Download,
  ExternalLink,
  FileText,
  Globe,
  Play,
  Settings,
  Upload,
  Users,
  X,
} from "lucide-react";
import { runProgram, type DebugEvent } from "../index";

const starterCode = `licznik <- 1
suma <- 0

dopóki licznik <= 5 wykonuj
    suma <- suma + licznik
    wypisz(suma)
    licznik <- licznik + 1

wypisz("Gotowe")`;

type ConsoleLine = {
  kind: "output" | "success" | "error" | "info";
  text: string;
};

const lineHeight = 22.4;
const editorTopPadding = 16;

const examples = [
  {
    name: "Czy liczba jest pierwsza",
    code: `wprowadź(n)
czy_pierwsza <- prawda

jeżeli n < 2 wtedy
    czy_pierwsza <- fałsz
inaczej
    dzielnik <- 2
    dopóki dzielnik * dzielnik <= n wykonuj
        jeżeli n mod dzielnik = 0 wtedy
            czy_pierwsza <- fałsz
            przerwij
        dzielnik <- dzielnik + 1

wypisz(czy_pierwsza)`,
  },
  {
    name: "Czy napis jest palindromem",
    code: `wprowadź(napis)
lewy <- 1
prawy <- długość(napis)
palindrom <- prawda

dopóki lewy < prawy wykonuj
    jeżeli napis[lewy] <> napis[prawy] wtedy
        palindrom <- fałsz
        przerwij
    lewy <- lewy + 1
    prawy <- prawy - 1

wypisz(palindrom)`,
  },
  {
    name: "Odwracanie napisu",
    code: `wprowadź(napis)
odwrocony <- ""

dla i od długość(napis) do 1 krok -1 wykonuj
    odwrocony <- odwrocony + napis[i]

wypisz(odwrocony)`,
  },
  {
    name: "Sito Eratostenesa",
    code: `n <- 30
pierwsza <- tablica [1..30]

dla i <- 1 .. n wykonuj
    pierwsza[i] <- prawda
pierwsza[1] <- fałsz

p <- 2
dopóki p * p <= n wykonuj
    jeżeli pierwsza[p] = fałsz wtedy
        p <- p + 1
        kontynuuj
    wielokrotnosc <- p * p
    dopóki wielokrotnosc <= n wykonuj
        pierwsza[wielokrotnosc] <- fałsz
        wielokrotnosc <- wielokrotnosc + p
    p <- p + 1

dla i <- 2 .. n wykonuj
    jeżeli pierwsza[i] wtedy
        wypisz(i)`,
  },
  {
    name: "Bubble sort",
    code: `liczby <- [7, 3, 9, 1, 5, 2]
n <- długość(liczby)

dla i <- 1 .. n - 1 wykonuj
    dla j <- 1 .. n - i wykonuj
        jeżeli liczby[j] > liczby[j + 1] wtedy
            temp <- liczby[j]
            liczby[j] <- liczby[j + 1]
            liczby[j + 1] <- temp

wypisz(liczby)`,
  },
  {
    name: "Merge sort",
    code: `funkcja scal(dane, lewy, srodek, prawy):
    pom <- tablica [lewy..prawy]
    i <- lewy
    j <- srodek + 1
    k <- lewy
    dopóki i <= srodek oraz j <= prawy wykonuj
        jeżeli dane[i] <= dane[j] wtedy
            pom[k] <- dane[i]
            i <- i + 1
        inaczej
            pom[k] <- dane[j]
            j <- j + 1
        k <- k + 1
    dopóki i <= srodek wykonuj
        pom[k] <- dane[i]
        i <- i + 1
        k <- k + 1
    dopóki j <= prawy wykonuj
        pom[k] <- dane[j]
        j <- j + 1
        k <- k + 1
    dla i <- lewy .. prawy wykonuj
        dane[i] <- pom[i]

funkcja merge_sort(dane, lewy, prawy):
    jeżeli lewy < prawy wtedy
        srodek <- (lewy + prawy) div 2
        merge_sort(dane, lewy, srodek)
        merge_sort(dane, srodek + 1, prawy)
        scal(dane, lewy, srodek, prawy)

liczby <- [8, 3, 6, 1, 7, 2, 5, 4]
merge_sort(liczby, 1, długość(liczby))
wypisz(liczby)`,
  },
  {
    name: "Wyszukiwanie binarne",
    code: `liczby <- [1, 3, 5, 7, 9, 11, 13]
szukana <- 9
lewy <- 1
prawy <- długość(liczby)
pozycja <- -1

dopóki lewy <= prawy wykonuj
    srodek <- (lewy + prawy) div 2
    jeżeli liczby[srodek] = szukana wtedy
        pozycja <- srodek
        przerwij
    inaczej jeżeli liczby[srodek] < szukana wtedy
        lewy <- srodek + 1
    inaczej
        prawy <- srodek - 1

wypisz(pozycja)`,
  },
];

const syntaxSections = [
  [
    "Zmienne i wartości",
    `liczba <- 10\ntekst <- "napis"\nlogiczna <- prawda\ninna <- fałsz`,
  ],
  ["Arytmetyka", `+   -   *   /\ndiv   mod\nwynik <- (a + b) * 2`],
  ["Porównania", `=   <>   <   >   <=   >=`],
  ["Logika", `warunek1 oraz warunek2\nwarunek1 lub warunek2\nnie warunek`],
  [
    "Warunek",
    `jeżeli warunek wtedy\n    instrukcje\ninaczej jeżeli warunek wtedy\n    instrukcje\ninaczej\n    instrukcje`,
  ],
  ["Pętla dopóki", `dopóki warunek wykonuj\n    instrukcje`],
  [
    "Pętla dla",
    `dla i od 1 do 10 krok 2 wykonuj\n    instrukcje\n\ndla i <- 1 .. 10 wykonuj\n    instrukcje\n\ndla i <- 1,3 .. 10 wykonuj\n    instrukcje`,
  ],
  [
    "Funkcja",
    `funkcja nazwa(argument1, argument2):\n    instrukcje\n    zwróć wartość\n\nwynik <- nazwa(a, b)`,
  ],
  [
    "Tablice",
    `dane <- tablica [1..500]\ndane[1] <- 10\nwynik <- dane[1]\n\nlista <- [10, 20, 30]`,
  ],
  ["Wejście i wyjście", `wprowadź(nazwa_zmiennej)\nwypisz(wartość)`],
  [
    "Sterowanie pętlą",
    `przerwij     // kończy najbliższą pętlę\nkontynuuj    // przechodzi do kolejnej iteracji`,
  ],
  [
    "Napisy i długość",
    `n <- długość(napis)\nznak <- napis[1]\nwynik <- "a" + "b"\n\nn <- długość(tablica)`,
  ],
];

function App() {
  const [code, setCode] = useState(
    () => localStorage.getItem("pseudo-ide-code") ?? starterCode,
  );
  const [consoleLines, setConsoleLines] = useState<ConsoleLine[]>([
    { kind: "info", text: "Konsola jest gotowa." },
  ]);
  const [debugEvents, setDebugEvents] = useState<DebugEvent[]>([]);
  const [debugIndex, setDebugIndex] = useState(-1);
  const [editorScroll, setEditorScroll] = useState(0);
  const [isRunning, setIsRunning] = useState(false);
  const [isMenuOpen, setIsMenuOpen] = useState(false);
  const [isSyntaxOpen, setIsSyntaxOpen] = useState(false);
  const editorRef = useRef<HTMLTextAreaElement>(null);
  const importRef = useRef<HTMLInputElement>(null);

  const lineNumbers = useMemo(
    () =>
      Array.from({ length: code.split("\n").length }, (_, index) => index + 1),
    [code],
  );
  const currentDebugEvent =
    debugIndex >= 0 ? debugEvents[debugIndex] : undefined;

  useEffect(() => {
    localStorage.setItem("pseudo-ide-code", code);
  }, [code]);

  const clearDebug = () => {
    setDebugEvents([]);
    setDebugIndex(-1);
  };

  const run = () => {
    setIsRunning(true);
    clearDebug();
    const nextLines: ConsoleLine[] = [];

    try {
      runProgram(code, {
        input: (name) => window.prompt(`Podaj wartość: ${name}`),
        output: (value) => nextLines.push({ kind: "output", text: value }),
      });
    } catch (error) {
      nextLines.push({
        kind: "error",
        text:
          error instanceof Error ? error.message : "Nieznany błąd programu.",
      });
    } finally {
      setConsoleLines(nextLines);
      setIsRunning(false);
    }
  };

  const scrollToDebugLine = (line: number) => {
    const textarea = editorRef.current;
    const gutter = document.querySelector<HTMLElement>(".line-numbers");

    if (!textarea) {
      return;
    }

    const lineTop = (line - 1) * lineHeight;
    const visibleTop = textarea.scrollTop;
    const visibleBottom =
      visibleTop + textarea.clientHeight - editorTopPadding * 2;
    let nextScrollTop = visibleTop;

    if (lineTop < visibleTop) {
      nextScrollTop = Math.max(0, lineTop - lineHeight);
    } else if (lineTop + lineHeight > visibleBottom) {
      nextScrollTop =
        lineTop - textarea.clientHeight + editorTopPadding * 2 + lineHeight * 2;
    }

    nextScrollTop = Math.max(0, nextScrollTop);
    textarea.scrollTop = nextScrollTop;
    setEditorScroll(nextScrollTop);

    if (gutter) {
      gutter.scrollTop = nextScrollTop;
    }
  };

  const startDebug = () => {
    const events: DebugEvent[] = [];
    let debugError: string | undefined;

    try {
      runProgram(code, {
        input: (name) => window.prompt(`Podaj wartość: ${name}`),
        trace: (event) => events.push(event),
      });
    } catch (error) {
      debugError =
        error instanceof Error ? error.message : "Nieznany błąd programu.";
    }

    setDebugEvents(events);
    setDebugIndex(events.length > 0 ? 0 : -1);

    if (events.length > 0) {
      scrollToDebugLine(events[0].line);
      setConsoleLines(
        events[0].output.map((text) => ({ kind: "output", text })),
      );
    } else {
      setConsoleLines([
        {
          kind: debugError ? "error" : "info",
          text: debugError ?? "Program nie zawiera instrukcji do debugowania.",
        },
      ]);
    }
  };

  const moveDebug = (nextIndex: number) => {
    if (debugEvents.length === 0) {
      return;
    }

    const boundedIndex = Math.max(
      0,
      Math.min(debugEvents.length - 1, nextIndex),
    );
    const event = debugEvents[boundedIndex];
    setDebugIndex(boundedIndex);
    setConsoleLines(event.output.map((text) => ({ kind: "output", text })));

    scrollToDebugLine(event.line);
  };

  const downloadFile = () => {
    const blob = new Blob([code], { type: "text/plain;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = "program.txt";
    link.click();
    URL.revokeObjectURL(url);
  };

  const importFile = (file: File | undefined) => {
    if (!file) {
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      setCode(String(reader.result ?? ""));
      clearDebug();
      setConsoleLines([{ kind: "info", text: `Wczytano ${file.name}.` }]);
    };
    reader.onerror = () => {
      setConsoleLines([
        { kind: "error", text: "Nie udało się odczytać pliku." },
      ]);
    };
    reader.readAsText(file);
  };

  const loadExample = (exampleCode: string) => {
    setCode(exampleCode);
    clearDebug();
    setConsoleLines([{ kind: "info", text: "Wczytano przykład." }]);
    setIsMenuOpen(false);
  };

  const handleEditorKeyDown = (
    event: React.KeyboardEvent<HTMLTextAreaElement>,
  ) => {
    if ((event.ctrlKey || event.metaKey) && event.key === "Enter") {
      event.preventDefault();
      run();
      return;
    }

    if (event.key !== "Tab") {
      return;
    }

    event.preventDefault();
    const textarea = event.currentTarget;
    const start = textarea.selectionStart;
    const end = textarea.selectionEnd;
    setCode(`${code.slice(0, start)}    ${code.slice(end)}`);

    requestAnimationFrame(() => {
      textarea.selectionStart = textarea.selectionEnd = start + 4;
    });
  };

  const syncScroll = () => {
    const textarea = editorRef.current;
    const gutter = document.querySelector<HTMLElement>(".line-numbers");

    if (textarea && gutter) {
      gutter.scrollTop = textarea.scrollTop;
      setEditorScroll(textarea.scrollTop);
    }
  };

  return (
    <main className="ide-shell">
      <header className="topbar">
        <button
          className="topbar-button"
          onClick={() => setIsMenuOpen(true)}
          title="Otwórz menu"
          aria-label="Otwórz menu"
        >
          <Settings size={18} />
        </button>
        <div className="product-title">
          <strong>psEduWIDE</strong>
          <span>interpreter pseudokodu</span>
        </div>
      </header>

      <div className="workbench">
        <section className="editor-panel" aria-label="Edytor pseudokodu">
          <div className="panelbar filebar">
            <div className="toolbar">
              <button
                onClick={run}
                disabled={isRunning}
                title="Uruchom program"
                aria-label="Uruchom program"
              >
                <Play size={15} fill="currentColor" />
              </button>
              <button
                onClick={startDebug}
                title="Rozpocznij debugowanie"
                aria-label="Rozpocznij debugowanie"
              >
                <Bug size={16} />
              </button>
              {debugEvents.length > 0 && (
                <>
                  <span className="toolbar-separator" />
                  <button
                    onClick={() => moveDebug(debugIndex - 1)}
                    disabled={debugIndex <= 0}
                    title="Poprzedni krok"
                    aria-label="Poprzedni krok"
                  >
                    <ChevronLeft size={17} />
                  </button>
                  <button
                    onClick={() => moveDebug(debugIndex + 1)}
                    disabled={debugIndex >= debugEvents.length - 1}
                    title="Następny krok"
                    aria-label="Następny krok"
                  >
                    <ChevronRight size={17} />
                  </button>
                  <button
                    onClick={() => moveDebug(debugEvents.length - 1)}
                    disabled={debugIndex >= debugEvents.length - 1}
                    title="Dokończ program"
                    aria-label="Dokończ program"
                  >
                    <ChevronsRight size={17} />
                  </button>
                </>
              )}
            </div>
          </div>

          <div className="editor">
            <div className="line-numbers" aria-hidden="true">
              {lineNumbers.map((line) => (
                <span
                  className={
                    currentDebugEvent?.line === line ? "current-number" : ""
                  }
                  key={line}
                >
                  {line}
                </span>
              ))}
            </div>
            <div className="editor-code">
              {currentDebugEvent && (
                <div
                  className="current-line"
                  style={{
                    top:
                      editorTopPadding +
                      (currentDebugEvent.line - 1) * lineHeight -
                      editorScroll,
                  }}
                />
              )}
              <textarea
                ref={editorRef}
                value={code}
                onChange={(event) => {
                  setCode(event.target.value);
                  clearDebug();
                }}
                onKeyDown={handleEditorKeyDown}
                onScroll={syncScroll}
                spellCheck={false}
                autoCapitalize="off"
                aria-label="Kod programu"
              />
            </div>
          </div>
        </section>

        <aside className="debug-panel" aria-label="Debugger">
          <div className="panelbar">
            <span>DEBUGGER</span>
            {currentDebugEvent && (
              <span>
                {debugIndex + 1}/{debugEvents.length}
              </span>
            )}
          </div>
          <div className="debug-content">
            {!currentDebugEvent ? (
              <p className="empty-state">
                Uruchom debugowanie, aby zobaczyć kolejne kroki programu.
              </p>
            ) : (
              <>
                <section className="debug-current">
                  <h2>Aktualny krok</h2>
                  <strong>Linia {currentDebugEvent.line}</strong>
                  <span>{currentDebugEvent.kind}</span>
                  <code>{currentDebugEvent.description}</code>
                </section>

                <section>
                  <h2>Zmienne</h2>
                  {Object.keys(currentDebugEvent.variables).length === 0 ? (
                    <p className="empty-state">Brak zmiennych.</p>
                  ) : (
                    <dl className="variable-list">
                      {Object.entries(currentDebugEvent.variables).map(
                        ([name, value]) => (
                          <div key={name}>
                            <dt>{name}</dt>
                            <dd>{value}</dd>
                          </div>
                        ),
                      )}
                    </dl>
                  )}
                </section>

                <section>
                  <h2>Funkcje</h2>
                  {currentDebugEvent.functions.length === 0 ? (
                    <p className="empty-state">Brak funkcji.</p>
                  ) : (
                    <ul className="function-list">
                      {currentDebugEvent.functions.map((name) => (
                        <li key={name}>{name}()</li>
                      ))}
                    </ul>
                  )}
                </section>

                <section>
                  <h2>Historia</h2>
                  <ol className="trace-list">
                    {debugEvents
                      .slice(0, debugIndex + 1)
                      .map((event, index) => (
                        <li
                          className={
                            index === debugIndex ? "current-trace" : ""
                          }
                          key={`${event.line}-${index}`}
                        >
                          <span>{event.line}</span>
                          <span>{event.kind}</span>
                        </li>
                      ))}
                  </ol>
                </section>
              </>
            )}
          </div>
        </aside>

        <section className="console-panel" aria-label="Konsola programu">
          <div className="panelbar">
            <span>KONSOLA</span>
            <button className="text-button" onClick={() => setConsoleLines([])}>
              wyczyść
            </button>
          </div>
          <div className="console-output" role="log" aria-live="polite">
            {consoleLines.length === 0 ? (
              <span className="empty-state">Brak wyników.</span>
            ) : (
              consoleLines.map((line, index) => (
                <div className={`console-line ${line.kind}`} key={index}>
                  <span>{line.text}</span>
                </div>
              ))
            )}
          </div>
        </section>
      </div>

      <input
        ref={importRef}
        type="file"
        accept=".txt,text/plain"
        onChange={(event) => importFile(event.target.files?.[0])}
        hidden
      />

      {isMenuOpen && (
        <div className="menu-layer" onMouseDown={() => setIsMenuOpen(false)}>
          <aside
            className="side-menu"
            aria-label="Menu główne"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <div className="side-menu-header">
              <strong>Menu</strong>
              <button
                onClick={() => setIsMenuOpen(false)}
                aria-label="Zamknij menu"
              >
                <X size={18} />
              </button>
            </div>

            <nav className="menu-actions">
              <button onClick={() => importRef.current?.click()}>
                <Upload size={16} />
                Importuj plik .txt
              </button>
              <button onClick={downloadFile}>
                <Download size={16} />
                Pobierz program.txt
              </button>
              <button
                onClick={() => {
                  setIsSyntaxOpen(true);
                  setIsMenuOpen(false);
                }}
              >
                <BookOpen size={16} />
                Instrukcja składni
              </button>
            </nav>

            <section className="menu-section">
              <h2>
                <FileText size={14} />
                Przykłady
              </h2>
              <div className="example-list">
                {examples.map((example) => (
                  <button
                    key={example.name}
                    onClick={() => loadExample(example.code)}
                  >
                    {example.name}
                  </button>
                ))}
              </div>
            </section>

            <section className="menu-section credits">
              <p>
                Autorstwa Bartosza Wójcika
                <br />
                Koło Naukowo-Dydaktyczne EduWI
              </p>
              <a href="https://eduwi.edu.pl/" target="_blank" rel="noreferrer">
                <ExternalLink size={14} />
                eduwi.edu.pl
              </a>
              <a
                href="https://www.instagram.com/kneduwi/"
                target="_blank"
                rel="noreferrer"
              >
                <Globe size={14} />
                Instagram
              </a>
              <a
                href="https://www.facebook.com/people/Koło-Naukowe-Eduwi-AGH/61590998039737/"
                target="_blank"
                rel="noreferrer"
              >
                <Users size={14} />
                Facebook
              </a>
            </section>
          </aside>
        </div>
      )}

      {isSyntaxOpen && (
        <div className="modal-layer" onMouseDown={() => setIsSyntaxOpen(false)}>
          <section
            className="syntax-modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="syntax-title"
            onMouseDown={(event) => event.stopPropagation()}
          >
            <div className="syntax-header">
              <div>
                <Code2 size={19} />
                <h1 id="syntax-title">Składnia pseudokodu</h1>
              </div>
              <button
                onClick={() => setIsSyntaxOpen(false)}
                aria-label="Zamknij instrukcję"
              >
                <X size={18} />
              </button>
            </div>
            <div className="syntax-grid">
              {syntaxSections.map(([title, syntax]) => (
                <article key={title}>
                  <h2>{title}</h2>
                  <pre>{syntax}</pre>
                </article>
              ))}
            </div>
          </section>
        </div>
      )}
    </main>
  );
}

export default App;
