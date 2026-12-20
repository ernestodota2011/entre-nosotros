import { AppError, canonical, hash, type Participant } from "./domain.ts";

export async function familyToken(id: string, adminHash: string, secret: string | undefined) {
  if (!secret || !/^[a-f0-9]{64}$/.test(secret)) {
    throw new AppError(503, "No pudimos validar el acceso familiar. Inténtalo más tarde.");
  }
  const familyKey = await hash("entre-nosotros:family-key:v1:" + secret);
  return hash("family:v1:" + id + ":" + adminHash + ":" + familyKey);
}

function simplified(name: string) {
  return canonical(name)
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

function oneEdit(a: string, b: string): boolean {
  if (a.length > b.length) return oneEdit(b, a);
  if (a.length < 5 || b.length - a.length > 1) return false;
  let i = 0;
  while (i < a.length && a[i] === b[i]) i++;
  if (a.length !== b.length) return a.slice(i) === b.slice(i + 1);
  return (
    a.slice(i + 1) === b.slice(i + 1) ||
    (i + 1 < a.length && a[i] === b[i + 1] && a[i + 1] === b[i] && a.slice(i + 2) === b.slice(i + 2))
  );
}

function rank(query: string, candidate: string) {
  if (canonical(query) === canonical(candidate)) return 0;
  const input = simplified(query);
  const actual = simplified(candidate);
  if (!input || !actual) return Infinity;
  if (input.replace(/ /g, "") === actual.replace(/ /g, "")) return 1;
  const remaining = actual.split(" ");
  const unmatched = input.split(" ").filter((word) => {
    const index = remaining.indexOf(word);
    if (index === -1) return true;
    remaining.splice(index, 1);
    return false;
  });
  if (!unmatched.length) return 2;
  if (unmatched.length === 1 && remaining.some((word) => oneEdit(unmatched[0]!, word))) return 3;
  return Infinity;
}

export function findName(people: Participant[], query: string) {
  const ranked = people.map(({ name }) => ({ name, score: rank(query, name) }));
  const best = Math.min(...ranked.map((item) => item.score));
  if (!Number.isFinite(best)) {
    throw new AppError(404, "No encontramos tu inscripción. Prueba con tu apellido o tu apodo.");
  }
  const matches = ranked.filter((item) => item.score === best);
  if (matches.length !== 1) {
    throw new AppError(409, "Hay varias coincidencias. Añade tu apellido o escribe el nombre completo con sus tildes.");
  }
  return matches[0]!.name;
}
