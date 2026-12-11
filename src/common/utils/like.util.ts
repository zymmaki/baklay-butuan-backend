/**
 * Escapes LIKE/ILIKE wildcards in user input so `%`, `_` and `\` match
 * literally (PostgreSQL's default LIKE escape character is the backslash).
 * Wrap the result yourself: `%${escapeLike(search)}%`. SKILL.md section 8.
 */
export const escapeLike = (s: string): string => s.replace(/[\\%_]/g, '\\$&');
