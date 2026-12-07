import { createRandom } from "./corpus.js";

/**
 * Code practice: real looking lines of code, written for Peckless, in the
 * languages a typist is likely to use. Code is where symbols, brackets,
 * Shift and camelCase live, which prose never trains.
 *
 * Lines are typed as one flowing text: indentation and line breaks become
 * single spaces, so the session rules stay the same as everywhere else.
 */
export const CODE_VERSION = "code_seed_1";

export type CodeLanguage = "typescript" | "python" | "rust";
export const CODE_LANGUAGES: ReadonlyArray<CodeLanguage> = ["typescript", "python", "rust"];

// These are lines of code to type, so template placeholders are meant literally.
// biome-ignore-start lint/suspicious/noTemplateCurlyInString: code to be typed
const SNIPPETS: Readonly<Record<CodeLanguage, ReadonlyArray<string>>> = {
  typescript: [
    "const total = items.reduce((sum, item) => sum + item.price, 0);",
    "export function clamp(value: number, min: number, max: number) {",
    "return Math.min(max, Math.max(min, value));",
    "const ids = new Set(users.map((user) => user.id));",
    "if (!response.ok) throw new Error(`Request failed: ${response.status}`);",
    "const [first, ...rest] = queue;",
    "type Result<T> = { ok: true; value: T } | { ok: false; error: string };",
    "export interface Lesson { id: string; keys: string[]; stars: number }",
    "const byDay = Object.groupBy(runs, (run) => run.date);",
    'await fetch(`/api/data/${kind}`, { method: "PUT", body });',
    "for (const [key, stat] of Object.entries(profile.keys)) {",
    "const sorted = [...scores].sort((a, b) => b - a);",
    "const timer = setTimeout(() => controller.abort(), 5000);",
    "export default defineConfig({ plugins: [react()] });",
    'const name = user?.profile?.name ?? "guest";',
    "items.filter((item) => item.done).length",
    'const { data, error } = await client.from("runs").select("*");',
    "useEffect(() => { document.title = `${count} new`; }, [count]);",
    "const ratio = hits / Math.max(1, hits + misses);",
    "return { ...state, cursor: state.cursor + 1 };",
    'switch (event.type) { case "insert": return add(event); }',
    "const pairs = keys.flatMap((a) => keys.map((b) => a + b));",
    "export const wpm = (chars: number, ms: number) => chars / 5 / (ms / 60_000);",
    'throw new TypeError("expected a string, got " + typeof input);',
    'const map = new Map<string, number>([["a", 1], ["b", 2]]);',
  ],
  python: [
    "def mean(values: list[float]) -> float:",
    "return sum(values) / len(values) if values else 0.0",
    'with open(path, "r", encoding="utf-8") as handle:',
    'rows = [line.strip().split(",") for line in handle]',
    "counts = {key: value for key, value in pairs if value > 0}",
    "for index, word in enumerate(words, start=1):",
    'print(f"{index:>3}: {word!r}")',
    'df = df[df["accuracy"] >= 0.95].sort_values("wpm")',
    "class KeyStat(NamedTuple): key: str; hits: int; misses: int",
    'raise ValueError(f"unknown mode: {mode}")',
    'if __name__ == "__main__":',
    "model.fit(X_train, y_train, epochs=10, batch_size=32)",
    "returns = prices.pct_change().dropna()",
    'best = max(runs, key=lambda run: run["wpm"])',
    "import numpy as np; weights = np.zeros((3, 4))",
    "async def fetch_all(urls): return await asyncio.gather(*map(get, urls))",
    'data["date"] = pd.to_datetime(data["date"])',
    "except (KeyError, IndexError) as error:",
    "sharpe = np.sqrt(252) * daily.mean() / daily.std()",
    "@dataclass(frozen=True)",
    "return {**defaults, **overrides}",
    'assert len(seen) == len(set(seen)), "duplicates"',
    'lines = [l for l in text.splitlines() if l and not l.startswith("#")]',
    "window = series.rolling(20).mean()",
    'print(*sorted(scores.items(), key=itemgetter(1)), sep="\\n")',
  ],
  rust: [
    "fn clamp(value: i32, min: i32, max: i32) -> i32 {",
    "value.max(min).min(max)",
    "let total: u64 = items.iter().map(|item| item.price).sum();",
    "pub struct Run { pub wpm: f32, pub accuracy: f32 }",
    "impl Default for Settings { fn default() -> Self { Self::new() } }",
    "let mut counts: HashMap<char, usize> = HashMap::new();",
    "*counts.entry(key).or_insert(0) += 1;",
    "match event { Event::Key(c) => push(c), Event::Back => pop(), _ => {} }",
    "let text = std::fs::read_to_string(&path)?;",
    "if let Some(best) = runs.iter().max_by_key(|r| r.score) {",
    "#[derive(Debug, Clone, PartialEq)]",
    "let words: Vec<&str> = line.split_whitespace().collect();",
    'Err(e) => return Err(format!("bad input: {e}").into()),',
    "for (i, ch) in target.chars().enumerate() {",
    "pub fn new(name: impl Into<String>) -> Self {",
    "let ratio = hits as f64 / (hits + misses).max(1) as f64;",
    "tokio::spawn(async move { tx.send(value).await });",
    'assert_eq!(parse("42"), Ok(42));',
    "let slice = &buffer[start..end];",
    "where T: Ord + Copy,",
    'println!("{:>5} {:.1}%", key, rate * 100.0);',
    "Ok(Self { keys: Vec::with_capacity(64) })",
    "let (left, right) = keys.split_at(keys.len() / 2);",
    "const MAX_EXTRAS: usize = 8;",
    "items.retain(|item| !item.done);",
  ],
};
// biome-ignore-end lint/suspicious/noTemplateCurlyInString: code to be typed

/**
 * About `minChars` characters of code in one language: whole lines in a
 * shuffled order, never the same line twice in a row.
 */
export function generateCode(language: CodeLanguage, minChars: number, seed: number): string {
  const lines = SNIPPETS[language];
  const random = createRandom(seed);
  const chosen: string[] = [];
  let length = 0;
  let last = -1;
  while (length < minChars) {
    let index = Math.floor(random() * lines.length);
    if (index === last) index = (index + 1) % lines.length;
    const line = (lines[index] ?? "").replace(/\s+/g, " ").trim();
    chosen.push(line);
    length += line.length + 1;
    last = index;
  }
  return chosen.join(" ");
}

/** Every snippet line, for tests that check the corpus can be typed. */
export function codeLines(language: CodeLanguage): ReadonlyArray<string> {
  return SNIPPETS[language];
}
