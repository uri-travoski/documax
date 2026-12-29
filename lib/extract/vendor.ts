// Match only the original email sender. Never infer credentials from AI output.
export function vendorPasswords(sender?: string | null): string[] {
  const raw = process.env.DOCUMAX_PDF_PASSWORDS;
  if (!raw || !sender) return [];
  try {
    const rules = JSON.parse(raw);
    if (!rules || typeof rules !== "object" || Array.isArray(rules)) throw Error();
    const address = sender.trim().toLowerCase();
    const domain = address.slice(address.lastIndexOf("@"));
    const entries = Object.entries(rules);
    for (const key of [address, domain]) {
      const match = entries.find(([name]) => name.trim().toLowerCase() === key);
      if (!match) continue;
      const values = match[1];
      if (!Array.isArray(values) || values.length > 10 ||
          !values.every(v => typeof v === "string" && v.length)) throw Error();
      return [...new Set<string>(values)];
    }
    return [];
  } catch {
    throw new Error("Invalid DOCUMAX_PDF_PASSWORDS configuration");
  }
}
